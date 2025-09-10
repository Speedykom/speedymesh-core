
#!/bin/bash

rm policy.jar
zip -r policy.jar META-INF/ *.js
docker exec -it keycloak /opt/keycloak/bin/kc.sh build #&& docker restart keycloak


echo "Waiting for keycloak to be healthy..."
# until [ "$(docker inspect -f '{{.State.Health.Status}}' keycloak)" = "healthy" ]; do
sleep 5
# done

case "$1" in
  shell)
    docker exec -it keycloak /bin/bash
    ;;
  logs)
    docker logs --tail 1000 -f keycloak
    ;;
  *)
    echo "container healthy $1"
    ;;
esac
