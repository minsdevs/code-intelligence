package dev.codeintelligence.ai;

import dev.codeintelligence.auth.TokenCryptoService;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;

/** Explicit per-user connections. OFF/reconnect preferences never fall back to an environment key. */
@Service
public class AiSettingsService {

    private static final int MAX_API_KEY_LENGTH = 4096;

    /** Same shape as MODEL_ID in desktop/src/ai-model-contracts.cjs. */
    private static final Pattern MODEL_ID = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._:-]{0,127}");

    public record SettingView(
            String provider,
            String model,
            String reasoningEffort,
            int maxOutputTokens,
            String keyMasked,
            boolean keySet,
            String state,
            int activeRequests) {}

    private final UserAiSettingRepository repository;
    private final TokenCryptoService crypto;
    private final AIProviderFactory providerFactory;
    private final TransactionTemplate transactions;
    private final AiPreferenceStore preferences;
    private final AiDispatchGate gate;
    private final AiDesktopGateway desktop;

    public AiSettingsService(
            UserAiSettingRepository repository,
            TokenCryptoService crypto,
            AIProviderFactory providerFactory,
            PlatformTransactionManager transactionManager,
            AiPreferenceStore preferences,
            AiDispatchGate gate) {
        this(repository, crypto, providerFactory, transactionManager, preferences, gate, null);
    }

    @Autowired
    public AiSettingsService(
            UserAiSettingRepository repository,
            TokenCryptoService crypto,
            AIProviderFactory providerFactory,
            PlatformTransactionManager transactionManager,
            AiPreferenceStore preferences,
            AiDispatchGate gate,
            AiDesktopGateway desktop) {
        this.repository = repository;
        this.crypto = crypto;
        this.providerFactory = providerFactory;
        this.transactions = new TransactionTemplate(transactionManager);
        // A control operation must commit before the admission monitor is released, even if the
        // caller happens to have an ambient transaction. No provider runs inside this transaction.
        this.transactions.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.preferences = preferences;
        this.gate = gate;
        this.desktop = desktop;
    }

    @Transactional(readOnly = true)
    public Optional<SettingView> get(long userId) {
        return preferences.find(userId).map(preference -> {
            Optional<StoredKey> key = "ENABLED".equals(preference.state())
                    ? getKey(userId).filter(value -> value.revision() == preference.revision())
                    : Optional.empty();
            String state =
                    "ENABLED".equals(preference.state()) && key.isEmpty() ? "RECONNECT_REQUIRED" : preference.state();
            AiGeneration generation = preferences.generation(userId);
            return new SettingView(
                    preference.provider(),
                    preference.model(),
                    generation.reasoningEffort(),
                    generation.maxOutputTokens(),
                    key.map(value -> mask(value.apiKey())).orElse(null),
                    key.isPresent(),
                    state,
                    activeRequests(userId));
        });
    }

    /** Returns the decrypted key (server-side only; never serialized to responses). */
    @Transactional(readOnly = true)
    public Optional<StoredKey> getKey(long userId) {
        // Without a chosen model there is nothing to connect to: no model is ever filled in.
        return preferences
                .activeCredential(userId)
                .filter(setting -> validModel(setting.model()))
                .flatMap(setting -> decrypt(setting)
                        .map(key -> new StoredKey(
                                setting.provider(), setting.model(), setting.generation(), key, setting.revision())));
    }

    private Optional<String> decrypt(AiPreferenceStore.ActiveCredential setting) {
        try {
            return Optional.of(crypto.decrypt(setting.keyVersion(), setting.nonce(), setting.encryptedKey()))
                    .filter(key -> StringUtils.hasText(key) && key.length() <= MAX_API_KEY_LENGTH);
        } catch (IllegalStateException unreadableCredential) {
            // A lost wrapping key, unknown key version or damaged ciphertext needs reconnect.
            // Only decryption is covered: database failures must still surface as failures.
            return Optional.empty();
        }
    }

    /** The saved key can be reused for a new model even when the saved model itself is unusable. */
    private Optional<String> storedApiKey(long userId, String provider) {
        return preferences
                .activeCredential(userId)
                .filter(setting -> provider.equals(setting.provider()))
                .flatMap(this::decrypt);
    }

    private String supportedProvider(String provider) {
        String normalized = provider == null ? "" : provider.strip().toLowerCase(Locale.ROOT);
        if (!"openai".equals(normalized) && (isDesktop() || !"gemini".equals(normalized))) {
            throw new InvalidAiSettingsException("Choose a supported AI provider.");
        }
        return normalized;
    }

    public SettingView set(
            long userId,
            String provider,
            String model,
            String reasoningEffort,
            Integer maxOutputTokens,
            String apiKey) {
        gate.requireSafety();
        String normalizedProvider = supportedProvider(provider);
        String normalizedModel = model == null ? "" : model.strip();
        if (!validModel(normalizedModel)) {
            throw new InvalidAiSettingsException("Choose a model from the provider's list.");
        }
        AiGeneration generation = AiGeneration.validated(normalizedProvider, reasoningEffort, maxOutputTokens);
        String key = apiKey == null ? "" : apiKey.strip();
        if (key.length() > MAX_API_KEY_LENGTH) {
            throw new InvalidAiSettingsException("API key exceeds the 4096 character limit.");
        }
        String suppliedKey = key;
        if (isDesktop()) desktop.latch();
        PendingConnection pending = gate.control(() -> transactions.execute(status -> {
            String selectedKey = suppliedKey;
            if (!StringUtils.hasText(selectedKey)) {
                selectedKey = storedApiKey(userId, normalizedProvider).orElse("");
            }
            if (!StringUtils.hasText(selectedKey)) {
                throw new InvalidAiSettingsException("Enter an API key before saving this provider.");
            }
            return new PendingConnection(preferences.beginSave(userId), selectedKey);
        }));
        // Desktop Save stores the key while main remains OFF. Its first provider request requires
        // separate budget activation and request approval; Save never performs a network probe.
        if (!isDesktop())
            gate.call(userId, () -> preferences.revisionMatches(userId, pending.revision(), false), () -> {
                providerFactory
                        .create(normalizedProvider, pending.apiKey(), normalizedModel, generation)
                        .testConnection();
                return null;
            });
        var encrypted = crypto.encrypt(pending.apiKey());
        return gate.control(() -> transactions.execute(status -> {
            if (!preferences.enable(userId, pending.revision(), normalizedProvider, normalizedModel)) {
                throw new AiSettingsChangedException();
            }
            preferences.saveGeneration(userId, generation);
            Optional<UserAiSetting> current = repository.findByUserId(userId);
            UserAiSetting setting =
                    current.orElseGet(() -> new UserAiSetting(userId, normalizedProvider, normalizedModel, encrypted));
            if (current.isPresent()) setting.update(normalizedProvider, normalizedModel, encrypted);
            repository.save(setting);
            return new SettingView(
                    normalizedProvider,
                    normalizedModel,
                    generation.reasoningEffort(),
                    generation.maxOutputTokens(),
                    mask(pending.apiKey()),
                    true,
                    "ENABLED",
                    activeRequests(userId));
        }));
    }

    /** Runs only when the user asks. A typed key is used once and not stored. */
    public List<AIProvider.Model> models(long userId, String provider, String apiKey) {
        gate.requireSafety();
        String normalizedProvider = supportedProvider(provider);
        String key = apiKey == null ? "" : apiKey.strip();
        if (key.isEmpty())
            key = storedApiKey(userId, normalizedProvider).orElseThrow(AiModelListException::keyRequired);
        if (key.length() > MAX_API_KEY_LENGTH || key.chars().anyMatch(c -> c <= 0x20 || c == 0x7f))
            throw AiModelListException.keyRejected();
        return isDesktop()
                ? desktop.models(userId, crypto.encrypt(key))
                : providerFactory
                        .create(normalizedProvider, key, "", AiGeneration.UNSAVED)
                        .models();
    }

    public SettingView clear(long userId) {
        RuntimeException latchFailure = null;
        try {
            if (isDesktop()) desktop.latch();
        } catch (RuntimeException failure) {
            latchFailure = failure;
        }
        SettingView result = gate.control(() -> {
            transactions.executeWithoutResult(status -> {
                preferences.disable(userId);
                repository.findByUserId(userId).ifPresent(repository::delete);
            });
            return get(userId).orElseThrow();
        });
        if (latchFailure != null) throw new AiSafetyUnavailableException();
        return result;
    }

    <T> T call(long userId, long revision, Supplier<T> action) {
        return gate.call(
                userId,
                () -> getKey(userId).filter(key -> key.revision() == revision).isPresent(),
                action);
    }

    String blockedReason() {
        return gate.blockedReason();
    }

    private static String mask(String key) {
        if (key == null || key.length() <= 8) {
            return "••••";
        }
        return key.substring(0, 4) + "…" + key.substring(key.length() - 4);
    }

    static boolean validModel(String model) {
        return model != null && MODEL_ID.matcher(model).matches();
    }

    private boolean isDesktop() {
        return desktop != null && desktop.enabled();
    }

    private int activeRequests(long userId) {
        return isDesktop() ? desktop.activeRequests() : gate.activeRequests(userId);
    }

    private record PendingConnection(long revision, String apiKey) {
        @Override
        public String toString() {
            return "PendingConnection[redacted]";
        }
    }

    public record StoredKey(String provider, String model, AiGeneration generation, String apiKey, long revision) {
        @Override
        public String toString() {
            return "StoredKey[redacted]";
        }
    }
}
