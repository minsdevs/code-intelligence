package dev.codeintelligence.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

class OpenAIProviderTest {

    private HttpServer server;
    private OpenAIProvider provider;
    private volatile String lastAuth = "";
    private volatile String lastPath = "";
    private volatile String lastBody = "";
    private volatile int listStatus = 200;
    private volatile String listBody = "";
    private String base;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/models/any-listed-model", this::model);
        server.createContext("/v1/models", this::list);
        server.createContext("/v1/chat/completions", this::chat);
        server.createContext("/v1/embeddings", this::embed);
        server.start();
        base = "http://127.0.0.1:" + server.getAddress().getPort();
        provider = provider(new AiGeneration("low", 2048));
    }

    private OpenAIProvider provider(AiGeneration generation) {
        return new OpenAIProvider(
                new AiProperties.OpenAi("sk-environment-key", base, "text-embedding-3-small"),
                RestClient.builder(),
                JsonMapper.builder().build(),
                "sk-test-key",
                "any-listed-model",
                generation);
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void chatParsesJsonModeResponse() {
        AIProvider.ChatResponse response = provider.chat(new AIProvider.ChatRequest("sys", "QUESTION:\nhello\n", true));
        assertThat(response.explanation()).isEqualTo("Redis stores sessions.");
        assertThat(response.claims()).hasSize(1);
        assertThat(response.claims().getFirst().confidence()).isEqualTo("CONFIRMED");
        assertThat(response.promptTokens()).isEqualTo(10);
        assertThat(lastAuth).isEqualTo("Bearer sk-test-key");
        assertThat(lastPath).isEqualTo("/v1/chat/completions");
        assertThat(lastBody)
                .contains(
                        "\"model\":\"any-listed-model\"",
                        "\"max_completion_tokens\":2048",
                        "\"reasoning_effort\":\"low\"");
    }

    @Test
    void theModelDefaultEffortIsNotSent() {
        provider(new AiGeneration(null, 256)).chat(new AIProvider.ChatRequest("sys", "hello", true));
        assertThat(lastBody).contains("\"max_completion_tokens\":256").doesNotContain("reasoning_effort");
    }

    @Test
    void listsNewestChatModelsWithTheirShutdownDates() {
        listBody = """
                {"object":"list","data":[
                  {"id":"older","created":1,"shutdown_date":"2027-01-14"},
                  {"id":"text-embedding-3-small","created":9},
                  {"id":"newer","created":2,"shutdown_date":null},
                  {"id":"bad id","created":3},
                  {"id":"newer","created":2}]}
                """;
        assertThat(provider.models())
                .containsExactly(new AIProvider.Model("newer", null), new AIProvider.Model("older", "2027-01-14"));
        assertThat(lastAuth).isEqualTo("Bearer sk-test-key");
        assertThat(lastPath).isEqualTo("/v1/models");
    }

    @Test
    void aFailedModelListIsClassifiedWithoutProviderText() {
        listBody = "{\"error\":{\"message\":\"provider private text\"}}";
        for (int status : new int[] {401, 403, 429, 500, 200}) {
            listStatus = status;
            assertThatThrownBy(provider::models).isInstanceOfSatisfying(AiModelListException.class, failure -> {
                assertThat(failure.getBody().getProperties())
                        .containsEntry(
                                "code",
                                status == 401 || status == 403 ? "AI_MODELS_KEY_REJECTED" : "AI_MODELS_UNAVAILABLE");
                assertThat(failure.getBody().getDetail()).doesNotContain("private");
                assertThat(failure.getCause()).isNull();
            });
        }
    }

    @Test
    void embedPadsTo1536() {
        float[] vector = provider.embed("hello");
        assertThat(vector).hasSize(1536);
        assertThat(vector[0]).isEqualTo(0.5f);
        assertThat(lastPath).isEqualTo("/v1/embeddings");
    }

    @Test
    void testConnectionChecksSelectedModel() {
        provider.testConnection();
        assertThat(lastAuth).isEqualTo("Bearer sk-test-key");
        assertThat(lastPath).isEqualTo("/v1/models/any-listed-model");
    }

    @Test
    void rejectsDisallowedHostEvenWithoutEnvironmentKey() {
        assertThatThrownBy(() -> new AiProperties.OpenAi("", "https://evil.example", "e").validate())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("not allowed");
    }

    @Test
    void rejectsPlaintextTransportForRemoteProviderHost() {
        assertThatThrownBy(() -> new AiProperties.OpenAi("", "http://api.openai.com", "e").validate())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("https");
    }

    private void chat(HttpExchange exchange) throws IOException {
        lastAuth = header(exchange, "Authorization");
        lastPath = exchange.getRequestURI().getPath();
        lastBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        respond(exchange, """
                {"choices":[{"message":{"content":"{\\"explanation\\":\\"Redis stores sessions.\\",\\"claims\\":[{\\"text\\":\\"sessions\\",\\"confidence\\":\\"CONFIRMED\\",\\"evidence\\":[\\"file:Auth.java:1\\"]}],\\"alternatives\\":[]}"}}],"usage":{"prompt_tokens":10,"completion_tokens":4}}
                """);
    }

    private void embed(HttpExchange exchange) throws IOException {
        lastPath = exchange.getRequestURI().getPath();
        exchange.getRequestBody().readAllBytes();
        respond(exchange, "{\"data\":[{\"embedding\":[0.5,0.25]}]}");
    }

    private void list(HttpExchange exchange) throws IOException {
        lastAuth = header(exchange, "Authorization");
        lastPath = exchange.getRequestURI().getPath();
        respond(exchange, listStatus, listBody);
    }

    private void model(HttpExchange exchange) throws IOException {
        lastAuth = header(exchange, "Authorization");
        lastPath = exchange.getRequestURI().getPath();
        respond(exchange, "{}");
    }

    private static String header(HttpExchange exchange, String name) {
        List<String> values = exchange.getRequestHeaders().get(name);
        return values == null || values.isEmpty() ? "" : values.getFirst();
    }

    private static void respond(HttpExchange exchange, String body) throws IOException {
        respond(exchange, 200, body);
    }

    private static void respond(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }
}
