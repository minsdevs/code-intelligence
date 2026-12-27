package dev.codeintelligence.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.eclipse.jgit.internal.storage.file.ObjectDirectory;
import org.eclipse.jgit.lib.Config;
import org.eclipse.jgit.lib.Constants;
import org.eclipse.jgit.lib.ObjectId;
import org.eclipse.jgit.lib.ObjectInserter;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class PrivateGitObjectsTest {
    @TempDir
    Path temp;

    @Test
    void neverBorrowsObjectsFromAnotherRepositoryEvenWhenAlternatesAppearLater() throws Exception {
        Path foreign = temp.resolve("foreign");
        Path own = temp.resolve("own");
        ObjectId borrowed;
        try (ObjectDirectory source = PrivateGitObjects.open(foreign, new Config())) {
            source.create();
            borrowed = insert(source, "only in the other repository");
        }
        try (ObjectDirectory objects = PrivateGitObjects.open(own, new Config())) {
            objects.create();
            ObjectId kept = insert(objects, "written by the product");
            assertThat(objects.has(borrowed)).isFalse();

            Path alternates = own.resolve("objects/info/alternates");
            Files.createDirectories(alternates.getParent());
            Files.writeString(alternates, foreign.resolve("objects") + "\n");

            assertThat(objects.has(borrowed)).isFalse();
            assertThat(objects.has(kept)).isTrue();
        }
        try (ObjectDirectory reopened = PrivateGitObjects.open(own, new Config())) {
            assertThat(reopened.has(borrowed)).isFalse();
        }
    }

    private static ObjectId insert(ObjectDirectory objects, String text) throws Exception {
        try (ObjectInserter inserter = objects.newInserter()) {
            ObjectId id = inserter.insert(Constants.OBJ_BLOB, text.getBytes(StandardCharsets.UTF_8));
            inserter.flush();
            return id;
        }
    }
}
