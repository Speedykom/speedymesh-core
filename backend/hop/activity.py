import os
import time
import threading
import docker

REDIS_KEY_PREFIX = "hop_last_activity:"

_cleanup_started = False
_cleanup_lock = threading.Lock()


def get_inactivity_timeout() -> int:
    return int(os.getenv("HOP_INACTIVITY_TIMEOUT_SECONDS", str(3 * 3600)))


def refresh_activity(redis_client, hop_instance_label: str) -> None:
    timeout = get_inactivity_timeout()
    redis_client.set(
        REDIS_KEY_PREFIX + hop_instance_label,
        str(time.time()),
        ex=timeout * 2,
    )


def _run_cleanup(redis_client) -> None:
    while True:
        time.sleep(60)
        try:
            timeout = get_inactivity_timeout()
            now = time.time()

            client = docker.from_env()
            containers = client.containers.list(filters={"label": "hop_instance"})

            for container in containers:
                hop_label = container.labels.get("hop_instance", "")
                if not hop_label:
                    continue

                key = REDIS_KEY_PREFIX + hop_label
                raw = redis_client.get(key)

                if raw is None:
                    redis_client.set(key, str(now), ex=timeout * 2)
                    print(f"[hop cleanup] seeded activity timer for existing container {container.name} (label={hop_label})")
                    continue

                last_seen = float(raw)
                idle = now - last_seen
                if idle > timeout:
                    print(f"[hop cleanup] removing inactive container {container.name} (idle {idle:.0f}s > {timeout}s)")
                    try:
                        container.stop()
                        container.remove()
                        redis_client.delete(key)
                        print(f"[hop cleanup] removed container {container.name}")
                    except docker.errors.NotFound:
                        redis_client.delete(key)
                    except Exception as exc:
                        print(f"[hop cleanup] failed to remove container {container.name}: {exc}")
        except Exception as exc:
            print(f"[hop cleanup] cleanup loop error: {exc}")


def start_inactivity_cleanup(redis_client) -> None:
    global _cleanup_started
    with _cleanup_lock:
        if _cleanup_started:
            return
        _cleanup_started = True

    t = threading.Thread(
        target=_run_cleanup, args=(redis_client,), daemon=True, name="hop-inactivity-cleanup"
    )
    t.start()
    print(f"[hop cleanup] inactivity cleanup thread started (timeout={get_inactivity_timeout()}s)")
