FROM python:3.15.3-slim-bookworm@sha256:d774b04182cb28e408cc2857045ca7de23fcd4e813e901ea7c7038c0f43c8017 AS policies
WORKDIR /policies
COPY custom-policies/*.js ./
COPY custom-policies/META-INF/keycloak-scripts.json ./META-INF/
RUN python -m zipfile -c /policy.jar META-INF *.js

FROM quay.io/keycloak/keycloak:26.8.4-2@sha256:d6fa62cdbf02f731d58ecc23d26dc90d3696a7bd839d6452189ad19b454bb165
ENV KC_FEATURES=token-exchange,account-api,admin-fine-grained-authz:v1,scripts \
    KC_DB=postgres \
    KC_HEALTH_ENABLED=true
COPY --from=policies --chown=keycloak:keycloak /policy.jar /opt/keycloak/providers/policy.jar
RUN /opt/keycloak/bin/kc.sh build
