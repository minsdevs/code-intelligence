package dev.codeintelligence.common.web;

import java.net.URI;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpRequest;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponse;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Keeps the request path in the {@code instance} field of error responses. Spring Framework 7.1
 * stopped filling it by default (spring-framework#35969), but it is part of this API's responses.
 */
@Configuration(proxyBeanMethods = false)
class ProblemInstanceConfiguration implements WebMvcConfigurer {

    @Override
    public void addErrorResponseInterceptors(List<ErrorResponse.Interceptor> interceptors) {
        interceptors.add(new RequestPathInstance());
    }

    private static final class RequestPathInstance implements ErrorResponse.Interceptor {

        @Override
        public void handleError(ProblemDetail detail, @Nullable ErrorResponse errorResponse) {
            // The framework calls the variant below; without a request there is no path to add.
        }

        @Override
        public void handleError(ProblemDetail detail, @Nullable ErrorResponse errorResponse, HttpRequest request) {
            if (detail.getInstance() == null) {
                detail.setInstance(URI.create(request.getURI().getRawPath()));
            }
        }
    }
}
