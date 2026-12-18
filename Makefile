.DEFAULT_GOAL := help
ENV_FILE ?= .env
ENV_EXAMPLE ?= .env.example
COMPOSE = ENV_FILE="$(ENV_FILE)" docker compose --env-file "$(ENV_FILE)" -f docker-compose.dev.yml

FULL_COMPOSE = $(COMPOSE) -f docker-compose.dev-full.yml --profile pipelines --profile analytics
ALL_COMPOSE = $(COMPOSE) --profile pipelines --profile analytics

# Use an explicit shell group before detecting the host socket group.
SOCKET_GROUP = socket_gid=$${DOCKER_GID:-}; \
	if [ -z "$$socket_gid" ]; then \
		socket_gid=0; \
		if [ "$$(uname -s)" = Linux ]; then \
			socket_gid=$$(stat -c %g /var/run/docker.sock 2>/dev/null || printf '0'); \
		fi; \
	fi; \
	case "$$socket_gid" in ''|*[!0-9]*) echo 'Invalid Docker socket group.' >&2; exit 1 ;; esac; \
	line="DOCKER_GID=$$socket_gid"

.PHONY: dev dev-full setup setup-full start stop logs reset help

dev: setup
	@$(MAKE) --no-print-directory start

dev-full: setup-full
	@command -v docker >/dev/null || { echo 'Docker with Compose v2 is required.' >&2; exit 1; }
	@if grep -Eq '=__GENERATE(_AEAD)?__$$' "$(ENV_FILE)"; then echo 'Replace the secret markers or regenerate the environment file with make setup.' >&2; exit 1; fi
	$(FULL_COMPOSE) up --build --detach --wait --wait-timeout 900
	@printf '%s\n' 'Open http://localhost:3000 and sign in as admin.' 'Airflow: http://localhost:8081. Superset: http://localhost:8088.'

setup-full: setup
	@set -eu; \
	command -v openssl >/dev/null || { echo 'OpenSSL is required.' >&2; exit 1; }; \
	umask 077; \
	while IFS= read -r line || [ -n "$$line" ]; do \
		case "$$line" in ''|\#*) continue ;; esac; \
		name=$${line%%=*}; \
		if grep -q "^$$name=" "$(ENV_FILE)"; then continue; fi; \
		case "$$line" in \
			DOCKER_GID=*) $(SOCKET_GROUP) ;; \
			*=__GENERATE_AEAD__) line="$${line%=*}=$$(openssl rand -base64 32 | tr '+/' '-_')" ;; \
			*=__GENERATE__) line="$${line%=*}=$$(openssl rand -hex 32)" ;; \
		esac; \
		printf '\n%s\n' "$$line" >> "$(ENV_FILE)"; \
	done < "$(ENV_EXAMPLE)"

setup:
	@set -eu; \
	if [ -f "$(ENV_FILE)" ]; then \
		printf '%s\n' 'Keeping existing environment file.'; \
	else \
		command -v openssl >/dev/null || { echo 'OpenSSL is required.' >&2; exit 1; }; \
		umask 077; \
		tmp=$$(mktemp "$(ENV_FILE).XXXXXX"); \
		trap 'rm -f "$$tmp"' EXIT HUP INT TERM; \
		while IFS= read -r line || [ -n "$$line" ]; do \
			case "$$line" in \
				DOCKER_GID=*) $(SOCKET_GROUP) ;; \
				*=__GENERATE_AEAD__) line="$${line%=*}=$$(openssl rand -base64 32 | tr '+/' '-_')" ;; \
				*=__GENERATE__) line="$${line%=*}=$$(openssl rand -hex 32)" ;; \
			esac; \
			printf '%s\n' "$$line" >> "$$tmp"; \
		done < "$(ENV_EXAMPLE)"; \
		mv "$$tmp" "$(ENV_FILE)"; \
		printf '%s\n' 'Created environment file with random local secrets.'; \
	fi

start: setup
	@command -v docker >/dev/null || { echo 'Docker with Compose v2 is required.' >&2; exit 1; }
	@if grep -Eq '=__GENERATE(_AEAD)?__$$' "$(ENV_FILE)"; then echo 'Replace the secret markers or regenerate the environment file with make setup.' >&2; exit 1; fi
	$(COMPOSE) up --build --detach --wait --wait-timeout 900
	@printf '%s\n' 'Open http://localhost:3000 and sign in as admin.' 'The password is DEV_ADMIN_PASSWORD in .env.'

stop:
	$(ALL_COMPOSE) down

logs:
	$(ALL_COMPOSE) logs --follow --tail=100

reset:
	@printf '%s' 'Delete all development volumes and their data? Type reset: '; \
	read -r answer; \
	if [ "$$answer" = reset ]; then \
		$(ALL_COMPOSE) down --volumes --remove-orphans; \
	else \
		printf '%s\n' 'Reset cancelled.'; \
	fi

help:
	@printf '%s\n' \
	  'make dev         Create local secrets, build, and start Core' \
	  'make dev-full    Start Core with pipelines and dashboards' \
	  'make setup       Create .env without overwriting an existing file' \
	  'make setup-full  Add missing settings without changing existing values' \
	  'make start       Build and start Core, waiting for healthy services' \
	  'make stop        Stop all development services and keep volumes' \
	  'make logs        Follow all development service logs' \
	  'make reset       Ask before deleting development volumes' \
	  'make help        Show this help'
