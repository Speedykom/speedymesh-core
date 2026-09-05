"""Env contract between this code and the Hop workspace image (SPEED-1004).

A workspace image's entrypoint requires a specific set of environment
variables. When a deployment points ``BACKEND_HOP_INSTANCE_IMAGE`` at an image
whose contract this code does not satisfy, nothing rejects the pairing: the
stack starts, the per-user container is created, its entrypoint exits because a
variable it needs was never passed, and the first data-user login fails with a
Docker 409 surfaced as a 500 that names no cause. That is how the MinIO VFS
image (which needs ``MINIO_URL``) broke login on a build that only passes
``MINIO_HOST``.

The contract lives in ``workspace_env_contract.conf``.
This module is the Python reader, and is free of Django imports.
"""

import os
import sys

CONTRACT_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "workspace_env_contract.conf")


class UnknownWorkspaceImage(Exception):
    """An image with no declared contract.

    Fail closed: an undeclared image cannot be checked, so it must not be
    deployed on the assumption that it happens to fit.
    """


def _load(path=None):
    """Parse the contract file into (supplies, requirements)."""
    supplies, requirements = (), []
    with open(path or CONTRACT_FILE, encoding="utf-8") as handle:
        for line in handle:
            fields = line.split("#", 1)[0].split()
            if not fields:
                continue
            directive, rest = fields[0], fields[1:]
            if directive == "supplies":
                supplies = tuple(rest)
            elif directive == "requires" and len(rest) > 1:
                requirements.append((rest[0], tuple(rest[1:])))
    return supplies, tuple(requirements)


WORKSPACE_ENV_KEYS, IMAGE_ENV_REQUIREMENTS = _load()


def resolve_image(image=None):
    """Return the configured workspace image reference, or "" when unset.

    An unset value is not resolved to a default here on purpose: the default
    lives in manager.get_image() and duplicating it would put the same literal
    in two files that different pull requests change.
    """
    return (image or "").strip()


def repository_name(reference):
    """Return the final repository segment of an image reference.

    Matching a bare substring of the whole reference is unsafe: a tag can carry
    another image's name (registry/speedy-hop-custom:speedymesh-hop-minio), and
    an unrelated repository can contain a declared name as a substring
    (attacker.example/not-speedy-hop-custom-malware). Compare the repository
    segment exactly instead, with registry, tag and digest removed.
    """
    without_digest = reference.split("@", 1)[0]
    last_segment = without_digest.rsplit("/", 1)[-1]
    return last_segment.split(":", 1)[0]


def required_env_for_image(image=None):
    """Return the env keys the given workspace image's entrypoint requires."""
    reference = resolve_image(image)
    if not reference:
        raise UnknownWorkspaceImage(
            "No Hop workspace image is configured, so its env contract cannot be "
            "checked. Set BACKEND_HOP_INSTANCE_IMAGE."
        )
    repository = repository_name(reference)
    for marker, required in IMAGE_ENV_REQUIREMENTS:
        if repository == marker:
            return required
    raise UnknownWorkspaceImage(
        f"Hop workspace image '{reference}' has no declared env contract. Add a "
        "'requires' line to backend/hop/workspace_env_contract.conf so a deploy "
        "cannot silently pair it with code that does not feed it."
    )


def missing_env_for_image(image=None, supplied=None):
    """Return the required env keys this code does not pass for that image."""
    provided = set(WORKSPACE_ENV_KEYS if supplied is None else supplied)
    return tuple(key for key in required_env_for_image(image) if key not in provided)


def main(argv=None):
    """Read and validate the instance environment contract."""
    argv = sys.argv[1:] if argv is None else argv
    image = argv[0] if argv else os.getenv("BACKEND_HOP_INSTANCE_IMAGE", "")
    try:
        missing = missing_env_for_image(image)
    except UnknownWorkspaceImage as exc:
        sys.stderr.write(f"{exc}\n")
        return 1
    if missing:
        sys.stderr.write(
            f"{resolve_image(image)} needs {', '.join(missing)}, which this build "
            f"never passes (it passes {', '.join(WORKSPACE_ENV_KEYS)}).\n"
        )
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
