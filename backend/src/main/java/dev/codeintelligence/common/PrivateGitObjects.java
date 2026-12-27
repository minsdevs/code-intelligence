package dev.codeintelligence.common;

import java.io.File;
import java.io.IOException;
import java.nio.file.Path;
import org.eclipse.jgit.internal.storage.file.ObjectDirectory;
import org.eclipse.jgit.lib.Config;
import org.eclipse.jgit.util.FS;

/** Opens the object database of a repository that this product writes itself. */
public final class PrivateGitObjects {
    private static final File[] NO_ALTERNATES = {};

    private PrivateGitObjects() {}

    /**
     * Unlike {@code Git.open}, a plain {@link Config} loads no user or system configuration.
     * Since JGit 8 a database opened without an alternates list re-reads {@code info/alternates}
     * whenever that file changes. The explicit empty list means objects can never be borrowed from
     * another repository, even when such a file appears while the database is open.
     */
    public static ObjectDirectory open(Path git, Config config) throws IOException {
        return new ObjectDirectory(
                config,
                git.resolve("objects").toFile(),
                NO_ALTERNATES,
                FS.DETECTED,
                git.resolve("shallow").toFile());
    }
}
