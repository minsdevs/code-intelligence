package dev.codeintelligence.common.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.net.URI;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.mock.web.MockServletContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClientException;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

class ProblemInstanceConfigurationTest {

    private AnnotationConfigWebApplicationContext context;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        context = new AnnotationConfigWebApplicationContext();
        context.setServletContext(new MockServletContext());
        context.register(
                Mvc.class, ProblemInstanceConfiguration.class, ApiExceptionHandler.class, FailingController.class);
        context.refresh();
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @AfterEach
    void tearDown() {
        context.close();
    }

    @Test
    void frameworkErrorCarriesTheRequestPathWithoutTheQuery() throws Exception {
        mvc.perform(get(URI.create("/missing/a%20b?token=not-echoed")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.instance").value("/missing/a%20b"));
    }

    @Test
    void problemReturnedByAnExceptionHandlerCarriesTheRequestPath() throws Exception {
        mvc.perform(get("/upstream"))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.instance").value("/upstream"));
    }

    @Test
    void anExplicitInstanceIsKept() throws Exception {
        mvc.perform(get("/explicit"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.instance").value("/jobs/7"));
    }

    @EnableWebMvc
    static class Mvc {}

    @RestController
    static class FailingController {

        @GetMapping("/missing/{name}")
        String missing() {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }

        @GetMapping("/upstream")
        String upstream() {
            throw new RestClientException("synthetic");
        }

        @GetMapping("/explicit")
        ProblemDetail explicit() {
            ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.CONFLICT);
            problem.setInstance(URI.create("/jobs/7"));
            return problem;
        }
    }
}
