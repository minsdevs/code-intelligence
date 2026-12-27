package dev.codeintelligence.analysis.java;

import static dev.codeintelligence.analysis.java.JavaIncrementalTest.context;
import static dev.codeintelligence.analysis.java.JavaIncrementalTest.write;
import static org.assertj.core.api.Assertions.assertThat;

import dev.codeintelligence.analysis.core.AnalysisResult;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * The accepted Java syntax is a product decision (support policy: Java 21, no preview), not a side
 * effect of the Java version the product itself runs on.
 */
class JavaLanguageLevelTest {
    @TempDir
    Path root;

    @Test
    void acceptsJava21SyntaxAndReportsLaterSyntaxAsAParseFailure() throws Exception {
        write(root, "src/main/java/p/Current.java", """
                package p;
                class Current {
                    sealed interface Shape permits Circle, Square {}
                    record Circle(int radius) implements Shape {}
                    record Square(int side) implements Shape {}
                    int size(Shape shape) {
                        return switch (shape) {
                            case Circle(int radius) when radius > 9 -> 9;
                            case Circle(int radius) -> radius;
                            case Square(var side) -> side;
                        };
                    }
                }
                """);
        write(root, "src/main/java/p/Unnamed.java", """
                package p;
                class Unnamed {
                    int parse(String text) {
                        try { return Integer.parseInt(text); } catch (NumberFormatException _) { return 0; }
                    }
                }
                """);
        write(root, "src/main/java/p/ModuleImport.java", """
                package p;
                import module java.base;
                class ModuleImport {}
                """);
        write(root, "src/main/java/p/EarlyBody.java", """
                package p;
                class EarlyBody {
                    EarlyBody(int value) {}
                    EarlyBody(String text) { int value = text.length(); this(value); }
                }
                """);
        AnalysisResult result = new JavaAnalyzer().analyze(context(root));

        assertThat(result.fileOutcomes())
                .extracting(outcome -> outcome.path() + " " + outcome.reason())
                .containsExactlyInAnyOrder(
                        "src/main/java/p/Current.java JAVA_PARSED",
                        "src/main/java/p/Unnamed.java JAVA_PARSE_FAILED",
                        "src/main/java/p/ModuleImport.java JAVA_PARSE_FAILED",
                        "src/main/java/p/EarlyBody.java JAVA_PARSE_FAILED");
    }

    @Test
    void projectTypesWinOverTypesAddedToLaterJavaLibraries() throws Exception {
        write(
                root,
                "src/main/java/q/IO.java",
                "package q; public class IO { public static void println(String text) {} }");
        write(root, "src/main/java/p/Consumer.java", """
                package p;
                import q.*;
                class Consumer { void run() { IO.println("text"); } }
                """);
        AnalysisResult result = new JavaAnalyzer().analyze(context(root));
        assertThat(result.edges())
                .anyMatch(edge -> "CALLS".equals(edge.edgeType())
                        && edge.targetNaturalKey().contains("q.IO#println("));
    }
}
