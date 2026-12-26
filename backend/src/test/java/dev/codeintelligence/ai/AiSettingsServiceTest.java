package dev.codeintelligence.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import dev.codeintelligence.auth.TokenCryptoProperties;
import dev.codeintelligence.auth.TokenCryptoService;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.InOrder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.SimpleTransactionStatus;

class AiSettingsServiceTest {

    private static final String MODEL = "any-listed-model";
    private static final AiGeneration GENERATION = new AiGeneration("low", 4096);
    private static final String KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";

    @Test
    void validatesConnectionBeforePersistingNewKey() {
        UserAiSettingRepository repository = mock(UserAiSettingRepository.class);
        AIProvider provider = mock(AIProvider.class);
        AIProviderFactory factory = mock(AIProviderFactory.class);
        when(factory.create("openai", "sk-test-key", MODEL, GENERATION)).thenReturn(provider);
        PlatformTransactionManager transactionManager = transactionManager();
        AiSettingsService service = service(repository, factory, transactionManager);

        AiSettingsService.SettingView result = service.set(7L, "openai", MODEL, "low", 4096, "sk-test-key");

        assertThat(result.provider()).isEqualTo("openai");
        assertThat(result.model()).isEqualTo(MODEL);
        assertThat(result.reasoningEffort()).isEqualTo("low");
        assertThat(result.maxOutputTokens()).isEqualTo(4096);
        assertThat(result.keyMasked()).doesNotContain("test-key");
        verify(provider).testConnection();
        verify(repository).save(any(UserAiSetting.class));
        InOrder order = inOrder(provider, transactionManager);
        order.verify(provider).testConnection();
        order.verify(transactionManager).getTransaction(any(TransactionDefinition.class));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", " ", "../models", "a b", "model?x=1"})
    void requiresAChosenModelWithoutCallingProvider(String model) {
        UserAiSettingRepository repository = mock(UserAiSettingRepository.class);
        AIProviderFactory factory = mock(AIProviderFactory.class);
        AiSettingsService service = service(repository, factory);

        assertThatThrownBy(() -> service.set(7L, "openai", model, null, 4096, "sk-test-key"))
                .isInstanceOf(InvalidAiSettingsException.class)
                .hasMessageContaining("Choose a model from the provider's list.");
        verifyNoInteractions(factory);
    }

    @Test
    void rejectsOversizedKeyWithoutCallingProvider() {
        UserAiSettingRepository repository = mock(UserAiSettingRepository.class);
        AIProviderFactory factory = mock(AIProviderFactory.class);
        AiSettingsService service = service(repository, factory);

        assertThatThrownBy(() -> service.set(7L, "openai", MODEL, null, 4096, "x".repeat(4097)))
                .isInstanceOf(InvalidAiSettingsException.class)
                .hasMessageContaining("4096");
        verifyNoInteractions(repository, factory);
    }

    @Test
    void retainsExistingKeyWhenChangingOnlyTheModel() {
        UserAiSettingRepository repository = mock(UserAiSettingRepository.class);
        TokenCryptoService crypto = new TokenCryptoService(new TokenCryptoProperties(KEY));
        UserAiSetting existing = new UserAiSetting(7L, "openai", "previous-model", crypto.encrypt("sk-existing-key"));
        when(repository.findByUserId(7L)).thenReturn(Optional.of(existing));
        AIProvider provider = mock(AIProvider.class);
        AIProviderFactory factory = mock(AIProviderFactory.class);
        when(factory.create(eq("openai"), eq("sk-existing-key"), eq(MODEL), eq(GENERATION)))
                .thenReturn(provider);
        AiPreferenceStore preferences = preferences();
        var encrypted = crypto.encrypt("sk-existing-key");
        when(preferences.activeCredential(7L))
                .thenReturn(Optional.of(new AiPreferenceStore.ActiveCredential(
                        "openai",
                        "previous-model",
                        AiGeneration.UNSAVED,
                        1L,
                        encrypted.keyVersion(),
                        encrypted.nonce(),
                        encrypted.ciphertext())));
        AiSettingsService service = service(repository, crypto, factory, transactionManager(), preferences);

        AiSettingsService.SettingView result = service.set(7L, "openai", MODEL, "low", 4096, "");

        assertThat(result.keyMasked()).doesNotContain("existing-key");
        verify(provider).testConnection();
        verify(repository).save(existing);
        assertThat(existing.getModel()).isEqualTo(MODEL);
        verify(preferences).saveGeneration(7L, GENERATION);
    }

    @Test
    void rejectsLimitsTheProviderCouldNotAccept() {
        AIProviderFactory factory = mock(AIProviderFactory.class);
        AiSettingsService service = service(mock(UserAiSettingRepository.class), factory);

        for (Integer limit : new Integer[] {null, 0, 255, 128001})
            assertThatThrownBy(() -> service.set(7L, "openai", MODEL, null, limit, "sk-test-key"))
                    .isInstanceOf(InvalidAiSettingsException.class)
                    .hasMessageContaining("between 256 and 128000");
        assertThatThrownBy(() -> service.set(7L, "openai", MODEL, "extreme", 4096, "sk-test-key"))
                .isInstanceOf(InvalidAiSettingsException.class);
        assertThatThrownBy(() -> service.set(7L, "gemini", MODEL, "low", 4096, "synthetic-key"))
                .isInstanceOf(InvalidAiSettingsException.class)
                .hasMessageContaining("OpenAI models only");
        verifyNoInteractions(factory);
    }

    @Test
    void listsModelsWithATypedKeyOnceAndNeverStoresIt() {
        UserAiSettingRepository repository = mock(UserAiSettingRepository.class);
        AIProvider provider = mock(AIProvider.class);
        AIProviderFactory factory = mock(AIProviderFactory.class);
        List<AIProvider.Model> listed = List.of(new AIProvider.Model("listed", "2027-01-14"));
        when(factory.create("openai", "sk-typed-key", "", AiGeneration.UNSAVED)).thenReturn(provider);
        when(provider.models()).thenReturn(listed);

        assertThat(service(repository, factory).models(7L, "openai", " sk-typed-key "))
                .isEqualTo(listed);

        verify(provider).models();
        org.mockito.Mockito.verifyNoMoreInteractions(provider);
        verifyNoInteractions(repository);
    }

    @Test
    void theModelListNeedsAKeyAndRefusesAMalformedOneLocally() {
        AIProviderFactory factory = mock(AIProviderFactory.class);
        AiSettingsService service = service(mock(UserAiSettingRepository.class), factory);

        assertThatThrownBy(() -> service.models(7L, "openai", null))
                .isInstanceOfSatisfying(
                        AiModelListException.class,
                        failure -> assertThat(failure.getBody().getProperties())
                                .containsEntry("code", "AI_MODELS_KEY_REQUIRED"));
        for (String key : List.of("sk key", "sk\nkey", "x".repeat(4097)))
            assertThatThrownBy(() -> service.models(7L, "openai", key))
                    .isInstanceOfSatisfying(
                            AiModelListException.class,
                            failure -> assertThat(failure.getBody().getProperties())
                                    .containsEntry("code", "AI_MODELS_KEY_REJECTED"));
        verifyNoInteractions(factory);
    }

    private static AiSettingsService service(UserAiSettingRepository repository, AIProviderFactory factory) {
        return service(repository, factory, transactionManager());
    }

    private static AiSettingsService service(
            UserAiSettingRepository repository,
            AIProviderFactory factory,
            PlatformTransactionManager transactionManager) {
        return service(repository, new TokenCryptoService(new TokenCryptoProperties(KEY)), factory, transactionManager);
    }

    private static AiSettingsService service(
            UserAiSettingRepository repository, TokenCryptoService crypto, AIProviderFactory factory) {
        return service(repository, crypto, factory, transactionManager());
    }

    private static AiSettingsService service(
            UserAiSettingRepository repository,
            TokenCryptoService crypto,
            AIProviderFactory factory,
            PlatformTransactionManager transactionManager) {
        return service(repository, crypto, factory, transactionManager, preferences());
    }

    private static AiSettingsService service(
            UserAiSettingRepository repository,
            TokenCryptoService crypto,
            AIProviderFactory factory,
            PlatformTransactionManager transactionManager,
            AiPreferenceStore preferences) {
        return new AiSettingsService(
                repository,
                crypto,
                factory,
                transactionManager,
                preferences,
                new AiDispatchGate(new AiSafetyPolicy(new org.springframework.mock.env.MockEnvironment())));
    }

    private static AiPreferenceStore preferences() {
        AiPreferenceStore preferences = mock(AiPreferenceStore.class);
        when(preferences.beginSave(anyLong())).thenReturn(1L);
        when(preferences.revisionMatches(anyLong(), anyLong(), anyBoolean())).thenReturn(true);
        when(preferences.enable(anyLong(), anyLong(), anyString(), anyString())).thenReturn(true);
        return preferences;
    }

    private static PlatformTransactionManager transactionManager() {
        PlatformTransactionManager transactionManager = mock(PlatformTransactionManager.class);
        when(transactionManager.getTransaction(any(TransactionDefinition.class)))
                .thenReturn(new SimpleTransactionStatus());
        return transactionManager;
    }
}
