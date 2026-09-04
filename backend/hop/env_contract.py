"""Env contract between this code and the Hop workspace image (SPEED-1004).

A workspace image's entrypoint requires a specific set of environment
variables. When a deployment points ``BACKEND_HOP_INSTANCE_IMAGE`` at an image
whose contract this code does not satisfy, nothing rejects the pairing: the
stack starts, the per-user container is created, its entrypoint exits because a
variable it needs was never passed, and the first data-user login fails with a
Docker 409 surfaced as a 500 that names no cause. That is how the MinIO VFS
image (which needs ``MINIO_URL``) broke login on a build that only passes
``MINIO_HOST``.

This module is the single declaration of both sides of that contract. It is
deliberately free of Django imports so callers can read it
with a bare ``python3``, without a configured settings module.
"""

import os
import sys

# Image used when no workspace image is configured. ``manager.get_image()``
# resolves to this, so the preflight must check the same default.
DEFAULT_WORKSPACE_IMAGE = "speedykom/speedy-hop-custom:2.19.0"

# Environment keys ``manager.create_container`` passes to every workspace
# container. A backend test asserts this matches the actual call, so the
# declaration cannot drift away from the code.
WORKSPACE_ENV_KEYS = (
    "USER_ID",
    "MINIO_ACCESS_KEY",
    "MINIO_SECRET_KEY",
    "MINIO_HOST",
    "HOP_OPTIONS",
)

# Environment keys each known workspace image's entrypoint requires, matched on
# a substring of the image reference so registry prefixes and tags do not
# matter. Add an entry when a new workspace image is introduced.
IMAGE_ENV_REQUIREMENTS = (
    # MinIO VFS image (SPEED-938): /usr/local/bin/minio-vfs-entrypoint reads
    # MINIO_URL first and exits 2 when it is absent.
    ("speedymesh-hop-minio", ("MINIO_URL", "MINIO_ACCESS_KEY", "MINIO_SECRET_KEY")),
    # FTP image: reaches MinIO over the FTP bridge named by MINIO_HOST.
    ("speedy-hop-custom", ("MINIO_HOST", "MINIO_ACCESS_KEY", "MINIO_SECRET_KEY")),
)


class UnknownWorkspaceImage(Exception):
    """An image with no declared contract.

    Fail closed: an undeclared image cannot be checked, so it must not be
    deployed on the assumption that it happens to fit.
    """


def resolve_image(image=None):
    """Return the workspace image reference a deployment would actually use."""
    reference = (image or "").strip()
    return reference or DEFAULT_WORKSPACE_IMAGE


def required_env_for_image(image=None):
    """Return the env keys the given workspace image's entrypoint requires."""
    reference = resolve_image(image)
    for marker, required in IMAGE_ENV_REQUIREMENTS:
        if marker in reference:
            return required
    raise UnknownWorkspaceImage(
        f"Hop workspace image '{reference}' has no declared env contract. "
        "Add it to IMAGE_ENV_REQUIREMENTS in backend/hop/env_contract.py so a "
        "deploy cannot silently pair it with code that does not feed it."
    )


def missing_env_for_image(image=None, supplied=None):
    """Return the required env keys this code does not pass for that image."""
    provided = set(WORKSPACE_ENV_KEYS if supplied is None else supplied)
    return tuple(key for key in required_env_for_image(image) if key not in provided)


def main(argv=None):
    """Validate the contract. Exit 1 with a reason on mismatch."""
    argv = sys.argv[1:] if argv is None else argv
    image = argv[0] if argv else os.getenv("BACKEND_HOP_INSTANCE_IMAGE", "")
    try:
        missing = missing_env_for_image(image)
    except UnknownWorkspaceImage as exc:
        sys.stderr.write(f"{exc}\n")
        return 1
    if missing:
        sys.stderr.write(
            f"BACKEND_HOP_INSTANCE_IMAGE={resolve_image(image)} needs "
            f"{', '.join(missing)}, which this build never passes to a workspace "
            f"container (it passes {', '.join(WORKSPACE_ENV_KEYS)}). The container "
            "would start, exit immediately, and the first data-user login would "
            "fail. Deploy an image matching this code, or deploy the code that "
            "feeds this image.\n"
        )
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
