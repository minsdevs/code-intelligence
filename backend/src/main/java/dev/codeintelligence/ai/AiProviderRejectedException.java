package dev.codeintelligence.ai;

import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

/** The provider answered without a usable result. Usage is already settled and AI stays on. */
public class AiProviderRejectedException extends ErrorResponseException {
    static final String OUTPUT_EXHAUSTED = "OUTPUT_EXHAUSTED";
    private static final Set<String> REASONS = Set.of(
            "REASONING_EFFORT",
            "OUTPUT_LIMIT",
            "INPUT_TOO_LONG",
            "MODEL",
            "KEY",
            "RATE_LIMIT",
            OUTPUT_EXHAUSTED,
            "OTHER");

    AiProviderRejectedException(String reason) {
        super(
                HttpStatus.UNPROCESSABLE_CONTENT,
                ProblemDetail.forStatusAndDetail(
                        HttpStatus.UNPROCESSABLE_CONTENT,
                        "The AI provider did not return an answer. Review the model and its limits in Settings."),
                null);
        getBody().setTitle("AI request rejected");
        getBody().setProperty("code", "AI_PROVIDER_REJECTED");
        getBody().setProperty("reason", REASONS.contains(reason) ? reason : "OTHER");
    }
}
