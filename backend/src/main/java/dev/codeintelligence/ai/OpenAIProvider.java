package dev.codeintelligence.ai;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.json.JsonMapper;

public class OpenAIProvider implements AIProvider {

    /** The list endpoint does not describe capabilities; hide only ids that name a non-text product. */
    private static final Pattern NOT_CHAT = Pattern.compile(
            "embedding|whisper|tts|transcribe|dall-e|image|moderation|sora|realtime|audio|babbage|davinci|-instruct",
            Pattern.CASE_INSENSITIVE);

    private record Listed(Model model, long created) {}

    private final AiProperties.OpenAi properties;
    private final RestClient restClient;
    private final JsonMapper json;
    private final String apiKey;
    private final String chatModel;
    private final AiGeneration generation;

    /** The key and model are the user's saved choices; neither has a built-in or environment default. */
    public OpenAIProvider(
            AiProperties.OpenAi properties,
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
        return "openai";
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
        try {
            restClient
                    .get()
                    .uri("/v1/models/" + chatModel)
                    .header("Authorization", "Bearer " + apiKey)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientException e) {
            throw new AiConnectionException(e);
        }
    }

    @Override
    public List<Model> models() {
        try {
            return modelList(restClient
                    .get()
                    .uri("/v1/models")
                    .header("Authorization", "Bearer " + apiKey)
                    .retrieve()
                    .body(Map.class));
        } catch (RestClientException e) {
            throw listFailure(e);
        }
    }

    // Same rules as readModelList in desktop/src/ai-model-contracts.cjs.
    private static List<Model> modelList(Map<?, ?> response) {
        if (response == null || !(response.get("data") instanceof List<?> data)) {
            throw AiModelListException.unavailable();
        }
        Map<String, Listed> models = new LinkedHashMap<>();
        for (Object item : data) {
            if (!(item instanceof Map<?, ?> model) || !(model.get("id") instanceof String id)) {
                throw AiModelListException.unavailable();
            }
            if (!AiSettingsService.validModel(id) || NOT_CHAT.matcher(id).find()) {
                continue;
            }
            long created = model.get("created") instanceof Number number ? number.longValue() : 0;
            String shutdown =
                    model.get("shutdown_date") instanceof String date && date.matches("\\d{4}-\\d{2}-\\d{2}(T.*)?")
                            ? date.substring(0, 10)
                            : null;
            models.putIfAbsent(id, new Listed(new Model(id, shutdown), created));
        }
        return models.values().stream()
                .sorted(Comparator.comparingLong(Listed::created)
                        .reversed()
                        .thenComparing(listed -> listed.model().id()))
                .map(Listed::model)
                .toList();
    }

    static AiModelListException listFailure(RestClientException error) {
        return error instanceof RestClientResponseException response
                        && (response.getStatusCode().value() == 401
                                || response.getStatusCode().value() == 403)
                ? AiModelListException.keyRejected()
                : AiModelListException.unavailable();
    }

    /** Desktop sends exactly these fields through main; browser development sends them directly. */
    static Map<String, Object> chatBody(String model, AiGeneration generation, ChatRequest request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put(
                "messages",
                List.of(
                        Map.of("role", "system", "content", request.system()),
                        Map.of("role", "user", "content", request.user())));
        body.put("max_completion_tokens", generation.maxOutputTokens());
        if (generation.reasoningEffort() != null) {
            body.put("reasoning_effort", generation.reasoningEffort());
        }
        body.put("response_format", Map.of("type", "json_object"));
        body.put("stream", false);
        body.put("n", 1);
        body.put("store", false);
        body.put("service_tier", "default");
        return body;
    }

    @Override
    public ChatResponse chat(ChatRequest request) {
        Map<String, Object> body = chatBody(chatModel, generation, request);
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> response = restClient
                    .post()
                    .uri("/v1/chat/completions")
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("Authorization", "Bearer " + apiKey)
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
        chunk(response.explanation(), consumer);
    }

    @Override
    public float[] embed(String text) {
        Map<String, Object> body = Map.of("model", properties.embedModel(), "input", text);
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> response = restClient
                    .post()
                    .uri("/v1/embeddings")
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("Authorization", "Bearer " + apiKey)
                    .body(body)
                    .retrieve()
                    .body(Map.class);
            return parseEmbedding(response);
        } catch (RestClientException e) {
            throw new AiProviderException(e);
        }
    }

    private ChatResponse parseChat(Map<String, Object> response) {
        if (response == null) {
            return ChatResponse.empty("");
        }
        String content = "";
        Object choices = response.get("choices");
        if (choices instanceof List<?> list && !list.isEmpty() && list.getFirst() instanceof Map<?, ?> choice) {
            Object message = choice.get("message");
            if (message instanceof Map<?, ?> msg && msg.get("content") instanceof String text) {
                content = text;
            }
        }
        int prompt = 0;
        int completion = 0;
        if (response.get("usage") instanceof Map<?, ?> usage) {
            prompt = LlmJson.intValue(usage, "prompt_tokens");
            completion = LlmJson.intValue(usage, "completion_tokens");
        }
        return LlmJson.parse(json, content, prompt, completion);
    }

    private float[] parseEmbedding(Map<String, Object> response) {
        if (response != null
                && response.get("data") instanceof List<?> data
                && !data.isEmpty()
                && data.getFirst() instanceof Map<?, ?> first
                && first.get("embedding") instanceof List<?> values) {
            float[] vector = new float[1536];
            int n = Math.min(1536, values.size());
            for (int i = 0; i < n; i++) {
                if (values.get(i) instanceof Number number) {
                    vector[i] = number.floatValue();
                }
            }
            return vector;
        }
        return new float[1536];
    }

    static void chunk(String explanation, TokenConsumer consumer) {
        if (explanation == null || explanation.isBlank()) {
            return;
        }
        int size = 24;
        for (int i = 0; i < explanation.length(); i += size) {
            consumer.accept(explanation.substring(i, Math.min(explanation.length(), i + size)));
        }
    }

    private static String stripSlash(String url) {
        return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }
}
