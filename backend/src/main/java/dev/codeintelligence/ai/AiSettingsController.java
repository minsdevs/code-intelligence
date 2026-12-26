package dev.codeintelligence.ai;

import dev.codeintelligence.common.security.AuthenticatedUser;
import java.util.List;
import java.util.Optional;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AiSettingsController {

    public record SaveBody(
            String provider, String model, String reasoningEffort, Integer maxOutputTokens, String apiKey) {
        @Override
        public String toString() {
            return "AiSettingsSave[redacted]";
        }
    }

    public record ModelsBody(String provider, String apiKey) {
        @Override
        public String toString() {
            return "AiModelsRequest[redacted]";
        }
    }

    private final AiSettingsService settings;

    public AiSettingsController(AiSettingsService settings) {
        this.settings = settings;
    }

    @GetMapping("/api/ai/settings")
    public Optional<AiSettingsService.SettingView> get(@AuthenticationPrincipal AuthenticatedUser user) {
        return settings.get(user.userId());
    }

    @PutMapping("/api/ai/settings")
    public AiSettingsService.SettingView save(
            @RequestBody SaveBody body, @AuthenticationPrincipal AuthenticatedUser user) {
        if (body == null) {
            throw new InvalidAiQuestionException();
        }
        return settings.set(
                user.userId(),
                body.provider(),
                body.model(),
                body.reasoningEffort(),
                body.maxOutputTokens(),
                body.apiKey());
    }

    /** Contacts the provider with the key only. POST keeps the key out of URLs, caches and logs. */
    @PostMapping("/api/ai/settings/models")
    public List<AIProvider.Model> models(
            @RequestBody ModelsBody body, @AuthenticationPrincipal AuthenticatedUser user) {
        if (body == null) {
            throw new InvalidAiQuestionException();
        }
        return settings.models(user.userId(), body.provider(), body.apiKey());
    }

    @DeleteMapping("/api/ai/settings")
    public AiSettingsService.SettingView clear(@AuthenticationPrincipal AuthenticatedUser user) {
        return settings.clear(user.userId());
    }
}
