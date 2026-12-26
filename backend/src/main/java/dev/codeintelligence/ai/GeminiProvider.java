package dev.codeintelligence.ai;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.databind.json.JsonMapper;

public class GeminiProvider implements AIProvider {

    private final AiProperties.Gemini properties;
    private final RestClient restClient;
    private final JsonMapper json;
    private final String apiKey;
    private final String chatModel;
    private final AiGeneration generation;

    /** The key and model are the user's saved choices; neither has a built-in or environment default. */
    public GeminiProvider(
            AiProperties.Gemini properties,
            RestClient.Builder restClientBuilder,
            JsonMapper json,
            String apiKey,
            String chatModel,
            AiGeneration generation) {
        this.properties = properties;
        this.json = json;
        this.apiKey = apiKey;
        this.chatModel = chatModel;
        this.generation = generation;
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(60));
        this.restClient = restClientBuilder
                .clone()
                .baseUrl(stripSlash(properties.baseUrl()))
                .requestFactory(factory)
                .build();
    }

    @Override
    public boolean enabled() {
        return true;
    }

    @Override
    public String name() {
        return "gemini";
    }

    @Override
    public String model() {
        return chatModel;
    }

    @Override
    public String embeddingModel() {
        return properties.embedModel();
    }

    @Override
    public AiGeneration generation() {
        return generation;
    }

    @Override
    public void testConnection() {
        String path = "/v1beta/models/" + chatModel;
        try {
            restClient
                    .get()
                    .uri(path)
                    .header("x-goog-api-key", apiKey)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientException e) {
            throw new AiConnectionException(e);
        }
    }

    @Override
    public List<Model> models() {
        Map<?, ?> response;
        try {
            response = restClient
                    .get()
                    .uri("/v1beta/models?pageSize=1000")
                    .header("x-goog-api-key", apiKey)
                    .retrieve()
                    .body(Map.class);
        } catch (RestClientException e) {
            throw OpenAIProvider.listFailure(e);
        }
        if (response == null || !(response.get("models") instanceof List<?> list)) {
            throw AiModelListException.unavailable();
        }
        return list.stream()
                .filter(item -> item instanceof Map<?, ?> model
                        && model.get("supportedGenerationMethods") instanceof List<?> methods
                        && methods.contains("generateContent"))
                .map(item -> String.valueOf(((Map<?, ?>) item).get("name")).replaceFirst("^models/", ""))
                .filter(AiSettingsService::validModel)
                .distinct()
                .map(id -> new Model(id, null))
                .toList();
    }

    @Override
    public ChatResponse chat(ChatRequest request) {
        String path = "/v1beta/models/" + chatModel + ":generateContent";
        Map<String, Object> body = Map.of(
                "systemInstruction",
                Map.of("parts", List.of(Map.of("text", request.system()))),
                "contents",
                List.of(Map.of("role", "user", "parts", List.of(Map.of("text", request.user())))),
                "generationConfig",
                Map.of("responseMimeType", "application/json", "maxOutputTokens", generation.maxOutputTokens()));
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> response = restClient
                    .post()
                    .uri(path)
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("x-goog-api-key", apiKey)
                    .body(body)
                    .retrieve()
                    .body(Map.class);
            return parseChat(response);
        } catch (RestClientException e) {
            throw new AiProviderException(e);
        }
    }

    @Override
    public void stream(ChatRequest request, TokenConsumer consumer) {
        ChatResponse response = chat(request);
        OpenAIProvider.chunk(response.explanation(), consumer);
    }

    @Override
    public float[] embed(String text) {
        String path = "/v1beta/models/" + properties.embedModel() + ":embedContent";
        Map<String, Object> body =
                Map.of("content", Map.of("parts", List.of(Map.of("text", text))), "outputDimensionality", 1536);
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> response = restClient
                    .post()
                    .uri(path)
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("x-goog-api-key", apiKey)
                    .body(body)
                    .retrieve()
                    .body(Map.class);
            return parseEmbedding(response);
        } catch (RestClientException e) {
            throw new AiProviderException(e);
        }
    }

    private ChatResponse parseChat(Map<String, Object> response) {
        String content = "";
        if (response != null
                && response.get("candidates") instanceof List<?> candidates
                && !candidates.isEmpty()
                && candidates.getFirst() instanceof Map<?, ?> candidate
                && candidate.get("content") instanceof Map<?, ?> contentMap
                && contentMap.get("parts") instanceof List<?> parts
                && !parts.isEmpty()
                && parts.getFirst() instanceof Map<?, ?> part
                && part.get("text") instanceof String text) {
            content = text;
        }
        int prompt = 0;
        int completion = 0;
        if (response != null && response.get("usageMetadata") instanceof Map<?, ?> usage) {
            prompt = LlmJson.intValue(usage, "promptTokenCount");
            completion = LlmJson.intValue(usage, "candidatesTokenCount");
        }
        return LlmJson.parse(json, content, prompt, completion);
    }

    private float[] parseEmbedding(Map<String, Object> response) {
        float[] vector = new float[1536];
        if (response != null
                && response.get("embedding") instanceof Map<?, ?> embedding
                && embedding.get("values") instanceof List<?> values) {
            int n = Math.min(1536, values.size());
            for (int i = 0; i < n; i++) {
                if (values.get(i) instanceof Number number) {
                    vector[i] = number.floatValue();
                }
            }
        }
        return vector;
    }

    private static String stripSlash(String url) {
        return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }
}
