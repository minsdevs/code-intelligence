package dev.codeintelligence.ai;

import java.util.Set;

/** User-chosen request limits. Provider APIs report neither value, so both come from Settings. */
public record AiGeneration(String reasoningEffort, int maxOutputTokens) {
    static final int MIN_OUTPUT_TOKENS = 256;
    static final int MAX_OUTPUT_TOKENS = 128000;
    private static final Set<String> EFFORTS = Set.of("none", "minimal", "low", "medium", "high", "xhigh", "max");

    /** Shown until the user saves a choice. A null effort is the model's own default and is not sent. */
    static final AiGeneration UNSAVED = new AiGeneration(null, 4096);

    static AiGeneration validated(String provider, String reasoningEffort, Integer maxOutputTokens) {
        if (reasoningEffort != null && !EFFORTS.contains(reasoningEffort)) {
            throw new InvalidAiSettingsException("Choose a supported reasoning effort.");
        }
        if (reasoningEffort != null && !"openai".equals(provider)) {
            throw new InvalidAiSettingsException("Reasoning effort can be set for OpenAI models only.");
        }
        if (maxOutputTokens == null || maxOutputTokens < MIN_OUTPUT_TOKENS || maxOutputTokens > MAX_OUTPUT_TOKENS) {
            throw new InvalidAiSettingsException("Set the output token limit between 256 and 128000.");
        }
        return new AiGeneration(reasoningEffort, maxOutputTokens);
    }
}
