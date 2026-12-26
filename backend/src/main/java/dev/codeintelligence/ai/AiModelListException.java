package dev.codeintelligence.ai;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

/** Failure of the user-requested model list. Provider text and causes are never attached. */
public class AiModelListException extends ErrorResponseException {
    private AiModelListException(HttpStatus status, String code, String detail) {
        super(status, ProblemDetail.forStatusAndDetail(status, detail), null);
        getBody().setTitle("AI model list unavailable");
        getBody().setProperty("code", code);
    }

    static AiModelListException keyRequired() {
        return new AiModelListException(
                HttpStatus.BAD_REQUEST, "AI_MODELS_KEY_REQUIRED", "Enter an API key before loading models.");
    }

    static AiModelListException keyRejected() {
        return new AiModelListException(
                HttpStatus.UNPROCESSABLE_CONTENT, "AI_MODELS_KEY_REJECTED", "The AI provider refused this API key.");
    }

    static AiModelListException unavailable() {
        return new AiModelListException(
                HttpStatus.BAD_GATEWAY, "AI_MODELS_UNAVAILABLE", "The AI provider's model list could not be read.");
    }
}
