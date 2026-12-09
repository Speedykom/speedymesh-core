from http.cookies import SimpleCookie
from json import JSONEncoder
from keycloak import KeycloakOpenID
import logging
import os
import requests
import secrets
from typing import Dict, Optional, Tuple, Union
import urllib.parse

logger = logging.getLogger('SupersetClient')

_USER_PAGE_SIZE = 100

class SupersetClient:
    def __init__(self, base_url: str):
        self._base_url = base_url
        self._session = requests.Session()

    def get_access_token(self) -> str:
        # We assume that the client object is short-lived and that therefore we do not need to
        # bother about the token's lifetime and refresh tokens: simply return the access_token
        if hasattr(self, "_token"):
            return self._token["access_token"]

        keycloak_base_url = os.getenv("AIRFLOW_KEYCLOAK_INTERNAL_URL")
        keycloak_realm = os.getenv("AIRFLOW_KEYCLOAK_APP_REALM")
        keycloak_client_id = os.getenv("AIRFLOW_KEYCLOAK_CLIENT_ID")
        keycloak_client_secret = os.getenv("AIRFLOW_KEYCLOAK_CLIENT_SECRET")

        keycloak = KeycloakOpenID(server_url = keycloak_base_url, client_id = keycloak_client_id, client_secret_key = keycloak_client_secret, realm_name = keycloak_realm)
        self._token = keycloak.token(grant_type = 'client_credentials')
        return self._token['access_token']

    def authorize(self, headers: Dict, with_csrf: bool = False) -> Dict:
        token = self.get_access_token()
        auth_header = "Bearer {}".format(token)
        headers['Authorization'] = auth_header
        if with_csrf:
            csrf_token, session_cookie = self.get_csrf_session()
            headers['X-CSRF-TOKEN'] = csrf_token
            if session_cookie:
                headers['Cookie'] = session_cookie
                headers['Referer'] = self._base_url
        return headers

    def get_csrf_token(self) -> str:
        return self.get_csrf_session()[0]

    def get_csrf_session(self) -> Tuple[str, str]:
        """Return Superset's CSRF token together with the session cookie it belongs to.

        Superset only accepts a CSRF token that arrives with the Flask session
        issued in the same response. Its SESSION_COOKIE_DOMAIN is the public
        domain, while Airflow reaches Superset on the internal host
        (AIRFLOW_SUPERSET_BASE_URL, e.g. http://superset:8088). That host does
        not domain-match, so requests' cookiejar drops the cookie at set time
        and every write is refused with "The CSRF session token is missing"
        (SPEED-982). Read the raw Set-Cookie header and hand it back on the
        write instead of relying on the jar.
        """
        get_csrf_url = urllib.parse.urljoin(self._base_url, "/api/v1/security/csrf_token/")
        csrf_response = self._session.get(get_csrf_url, headers=self.authorize({}))
        if csrf_response.status_code >= 400:
            raise RuntimeError("Unable to obtain a CSRF token from Superset with status {}: {}".format(
                csrf_response.status_code, csrf_response.text))
        return csrf_response.json()['result'], self._session_cookie(csrf_response)

    @staticmethod
    def _session_cookie(response) -> str:
        """Rebuild a Cookie header from every Set-Cookie header, values only.

        Matching the response through the session that issued it, and reading
        all Set-Cookie headers rather than only the first, so a second cookie
        (Superset sending a session and a preference together, say) is not
        silently dropped. SimpleCookie keeps Domain/Path/Secure as morsel
        attributes, so this never echoes them back as if they were cookies.
        """
        raw_headers = []
        raw = response.headers.get('Set-Cookie')
        if raw:
            raw_headers.append(raw)
        get_all = getattr(getattr(getattr(response, 'raw', None), 'headers', None), 'get_all', None)
        if callable(get_all):
            extra = get_all('Set-Cookie')
            if isinstance(extra, (list, tuple)):
                for header in extra:
                    if header not in raw_headers:
                        raw_headers.append(header)
        if not raw_headers:
            return ''
        jar = SimpleCookie()
        for header in raw_headers:
            jar.load(header)
        return '; '.join("{}={}".format(name, morsel.value) for name, morsel in jar.items())

    def get_db_ids(self, db_name: Union[str, int]) -> Union[int, None]:
        if isinstance(db_name, int):
            return db_name

        db_query = urllib.parse.urlencode({ "q": JSONEncoder().encode({ "columns": ["id"], "filters": [{"col": "database_name", "opr": "eq", "value": db_name }] }) })
        get_db_url = urllib.parse.urljoin(self._base_url, "/api/v1/database/?{}".format(db_query))
        lookup_response = self._session.get(url = get_db_url, headers = self.authorize({}))
        if lookup_response.status_code >= 400:
            raise RuntimeError("Unable to retrieve list of databases from Superset with status {}: {} –".format(lookup_response.status_code, lookup_response.text))
        lookup_result = lookup_response.json()
        if lookup_result["count"] > 0:
            return lookup_result["result"][0]["id"]
        else:
            return None

    def ensure_db_exists(self, name: str, connection: str) -> int:
        db_id = self.get_db_ids(name)
        if db_id is not None:
            return db_id
        else:
            create_db_url = urllib.parse.urljoin(self._base_url, "/api/v1/database/")
            create_db_body = {
                "database_name": name,
                "sqlalchemy_uri": connection
            }
            create_response = self._session.post(url = create_db_url, headers = self.authorize({}, True), json = create_db_body)
            if create_response.status_code >= 400:
                # Only a uniqueness conflict is a recoverable race: Superset
                # enforces unique database_name and every DAG's prepare_db creates
                # the same connection concurrently, so a parallel run may have won
                # between the lookup above and this POST. Any other error (e.g. a
                # bad connection string, which Superset also returns as 422) must
                # surface, not be masked by re-reading a same-named DB.
                if self._is_name_conflict(create_response):
                    raced = self.get_db_ids(name)
                    if raced is not None:
                        return raced
                raise RuntimeError(
                    "Unable to establish DB link from Superset (status {}): {}".format(
                        create_response.status_code, create_response.text[:500]
                    )
                )
            create_result = create_response.json()
            return create_result["id"]

    @staticmethod
    def _is_name_conflict(response) -> bool:
        """True only when the response is Superset's unique-database_name
        conflict. Keyed on the message, not the status code, because Superset
        also returns 422 for unrelated validation errors (e.g. a bad URI)."""
        try:
            body = (response.text or "").lower()
        except Exception:
            body = ""
        if "already exists" in body or "already exist" in body:
            return True
        return getattr(response, "status_code", None) == 409

    def find_dataset(self, name: str, db_name: Union[str, int]) -> Union[Tuple[int, str], None]:
        db_id = self.get_db_ids(db_name)
        if db_id is None:
            raise RuntimeError("DB {} does not exist in Superset".format(db_name))
        dataset_query = urllib.parse.urlencode({ "q": JSONEncoder().encode({ "columns": ["id", "explore_url"], "filters": [{ "col": "database", "opr": "is", "value": db_id }, { "col": "table_name", "opr": "eq", "value": name }] }) })
        get_dataset_url = urllib.parse.urljoin(self._base_url, "/api/v1/dataset/?{}".format(dataset_query))
        dataset_response = self._session.get(url = get_dataset_url, headers = self.authorize({}))
        if dataset_response.status_code >= 400:
            raise RuntimeError("Failed to look up dataset {}".format(name))
        dataset_result = dataset_response.json()
        return [
            dataset_result["result"][0]["id"],
            dataset_result["result"][0]["explore_url"]

        ] if dataset_result["count"] > 0 else None

    def create_dataset(self, name: str, db_name: Union[str, int], owner_id: int) -> Tuple[int, str]:
        logger.debug("Creating new dataset %s in database %s with owner_id %s", name, db_name, owner_id)
        db_id = self.get_db_ids(db_name)
        if db_id is None:
            logger.error("DB %s does not exist in Superset", db_name)
            raise RuntimeError("DB {} does not exist in Superset".format(db_name))

        create_dataset_url = urllib.parse.urljoin(self._base_url, "/api/v1/dataset/")
        create_dataset_body = {
            "database": db_id,
            "table_name": name,
            "schema": "default",
            "owners": [owner_id]
        }
        create_response = self._session.post(url=create_dataset_url, headers=self.authorize({}, True), json=create_dataset_body)
        if create_response.status_code >= 400:
            logger.error("Failed to create dataset %s in database %s with status %d and message: %s and owner: %s", name, db_name, create_response.status_code, create_response.text, owner_id)
            raise RuntimeError("Failed to create Superset dataset {}".format(name))
        logger.info("Dataset %s in database %s successfully created", name, db_name)
        return self.find_dataset(name, db_name)

    def update_dataset(self, name: Union[str, int], db_name: Union[str, int]):
        logger.debug("Updating dataset %s in database %s", name, db_name)
        db_id = self.get_db_ids(db_name)
        if db_id is None:
            logger.error("DB %s does not exist in Superset", db_name)
            raise RuntimeError("DB {} does not exist in Superset".format(db_name))
        dataset_id = name if isinstance(name, int) else self.find_dataset(name, db_id)[0]
        if dataset_id is None:
            logger.error("Dataset %s not found in Superset", name)
            raise RuntimeError("Dataset {} not found in Superset".format(name))
        update_dataset_url = urllib.parse.urljoin(self._base_url, "/api/v1/dataset/{}/refresh".format(dataset_id))
        update_dataset_response = self._session.put(url = update_dataset_url, headers = self.authorize({}, True))
        if update_dataset_response.status_code >= 400:
            logger.error("Failed to update dataset %s", name)
            raise RuntimeError("Failed to update dataset {}".format(name))
        logger.info("Dataset %s in database %s updated", name, db_name)

    def invalidate_dataset_cache(self, dataset_id: int):
        """Make every cached query result of one dataset unreachable (SPEED-1725).

        Charts and native filters answer from Superset's query cache until it
        expires, so after a product run reloaded the table viewers kept seeing
        the previous rows. The refresh above only re-reads the columns; it
        does not touch cached results. Superset's own invalidation API cannot
        be used: it only knows results it recorded (off by default) and
        deletes them from a cache that does not hold chart results, so it
        reports success and clears nothing. The portal's custom endpoint
        moves the dataset's changed_on instead, which is part of every cache
        key, so nothing cached before can be served again.
        """
        invalidate_url = urllib.parse.urljoin(self._base_url, "/custom/invalidate-dataset-cache")
        response = self._session.post(
            url = invalidate_url,
            headers = self.authorize({}),
            json = {"dataset_id": dataset_id},
        )
        if response.status_code >= 400:
            logger.error("Failed to invalidate the cache of dataset %s with status %d and message: %s",
                         dataset_id, response.status_code, response.text)
            raise RuntimeError("Failed to invalidate the cache of Superset dataset {}".format(dataset_id))
        logger.info("Cache of dataset %s invalidated", dataset_id)

    def create_or_update_dataset(self, name: str, db_name: Union[str, int], owner_id: int) -> Tuple[int, str]:
        found = self.find_dataset(name, db_name)
        if found is None:
            return self.create_dataset(name, db_name, owner_id)
        else:
            dataset_id, explore_url = found
            self.update_dataset(dataset_id, db_name)
            # Creation sets owners; the update branch never did, so a dataset
            # that was first linked while the owner resolved wrongly (e.g. to
            # the admin, SPEED-990) stayed that way for every later run.
            self.ensure_dataset_owner(dataset_id, owner_id)
            return [dataset_id, explore_url]

    def get_dataset(self, dataset_id: int) -> Dict:
        """Read one dataset's detail record."""
        get_dataset_url = urllib.parse.urljoin(self._base_url, "/api/v1/dataset/{}".format(dataset_id))
        response = self._session.get(url = get_dataset_url, headers = self.authorize({}))
        if response.status_code >= 400:
            logger.error("Failed to read Superset dataset %s with status %d and message: %s",
                         dataset_id, response.status_code, response.text)
            raise RuntimeError("Failed to read Superset dataset {}".format(dataset_id))
        return response.json().get("result", {})

    def ensure_dataset_owner(self, dataset_id: int, owner_id: int):
        """Make sure owner_id owns the dataset, without dropping co-owners.

        Superset's PUT replaces the owner list rather than adding to it, so
        writing [owner_id] blindly would cut a dataset that has two owners
        down to one on every DAG run. Read the current owners first, leave
        them alone when owner_id is already among them, and otherwise write
        the union.

        The same PUT goes through DatasetPutSchema, which supplies a default
        for always_filter_main_dttm on any partial payload - so an unrelated
        flag would silently be reset to False each run. Send the dataset's
        current value back with the write instead.
        """
        detail = self.get_dataset(dataset_id)
        current = [owner["id"] for owner in detail.get("owners") or [] if "id" in owner]
        if owner_id in current:
            logger.debug("Dataset %s is already owned by %s", dataset_id, owner_id)
            return
        merged = current + [owner_id]

        payload = {"owners": merged}
        if "always_filter_main_dttm" in detail:
            payload["always_filter_main_dttm"] = detail["always_filter_main_dttm"]

        update_url = urllib.parse.urljoin(self._base_url, "/api/v1/dataset/{}".format(dataset_id))
        response = self._session.put(url = update_url, headers = self.authorize({}, True), json = payload)
        if response.status_code >= 400:
            logger.error("Failed to set owner %s on dataset %s with status %d and message: %s",
                         owner_id, dataset_id, response.status_code, response.text)
            raise RuntimeError("Failed to set owner on Superset dataset {}".format(dataset_id))
        logger.info("Dataset %s owners set to %s", dataset_id, merged)

    def find_user_id(self, username: str) -> Optional[int]:
        """Look up a Superset user's id by username, paging through the full list.

        The "columns" list must name every field the caller reads back: a
        column that isn't requested is silently absent from the row instead
        of raising, so requesting "user.username" (not a real column on this
        endpoint) meant every row was missing "username" and the lookup
        never matched -- silently returning the hardcoded admin fallback for
        every owner, not just ones who had never logged into Superset
        (SPEED-651). A single unpaginated page also missed any owner past
        the first page of Superset users.
        """
        page = 0
        while True:
            query = urllib.parse.urlencode({ "q": JSONEncoder().encode({
                "columns": ["id", "username"],
                "page_size": _USER_PAGE_SIZE,
                "page": page,
            }) })
            get_users_url = urllib.parse.urljoin(self._base_url, "/api/v1/security/users/?{}".format(query))
            users_response = self._session.get(url=get_users_url, headers=self.authorize({}))
            if users_response.status_code >= 400:
                raise RuntimeError(f"Unable to retrieve Superset users. Status code: {users_response.status_code}, Response: {users_response.text}")

            body = users_response.json()
            rows = body.get("result", [])
            # Ignore case, like Superset's login.
            wanted = (username or "").lower()
            for entry in rows:
                if (entry.get("username") or "").lower() == wanted:
                    return entry["id"]

            total = body.get("count")
            page += 1
            if not rows or (total is not None and page * _USER_PAGE_SIZE >= total):
                return None

    def find_role_id(self, name: str) -> Optional[int]:
        query = urllib.parse.urlencode({ "q": JSONEncoder().encode({
            "columns": ["id", "name"],
            "filters": [{"col": "name", "opr": "eq", "value": name}],
        }) })
        get_roles_url = urllib.parse.urljoin(self._base_url, "/api/v1/security/roles/?{}".format(query))
        roles_response = self._session.get(url=get_roles_url, headers=self.authorize({}))
        if roles_response.status_code >= 400:
            raise RuntimeError(f"Unable to retrieve Superset role {name}. Status code: {roles_response.status_code}, Response: {roles_response.text}")
        result = roles_response.json()
        return result["result"][0]["id"] if result.get("count") else None

    def ensure_user_id(self, username: str, email: Optional[str] = None) -> int:
        """Find the platform user in Superset, or provision it so datasets can
        be owned by them from creation (SPEED-651).

        Platform users were previously only created in Superset by
        CustomSupersetSecurityManager on their first OAuth login there, so an
        owner who had never logged into Superset resolved to no user and the
        dataset silently ended up owned by the admin account instead.
        """
        user_id = self.find_user_id(username)
        if user_id is not None:
            return user_id

        gamma_role_id = self.find_role_id("Gamma")
        create_user_body = {
            "username": username,
            "first_name": username.split(".")[0].title() or username,
            "last_name": (username.split(".")[-1].title() if "." in username else "User"),
            "email": email or f"{username}@users.speedymesh.invalid",
            "active": True,
            "roles": [gamma_role_id] if gamma_role_id else [],
            # Never used to log in: platform users authenticate through
            # Keycloak OAuth (CustomSupersetSecurityManager), not this
            # password. A random value avoids provisioning a guessable one.
            "password": secrets.token_urlsafe(32),
        }
        create_user_url = urllib.parse.urljoin(self._base_url, "/api/v1/security/users/")
        create_response = self._session.post(url=create_user_url, headers=self.authorize({}, True), json=create_user_body)
        if create_response.status_code >= 400:
            logger.error("Failed to provision Superset user %s with status %d and message: %s", username, create_response.status_code, create_response.text)
            raise RuntimeError("Failed to provision Superset user {}".format(username))
        logger.info("Superset user %s provisioned", username)
        return create_response.json()["id"]

    def grant_dataset_access_to_role(self, dataset_id: int, owner_id: Optional[int] = None):
        """Grant the canonical consumer role access to a Superset dataset, and
        add the dataset's owner as a member of that role so their data-access
        does not wait for a Superset login to sync the role from Keycloak
        (SPEED-651)."""
        payload = {"dataset_id": dataset_id}
        if owner_id is not None:
            payload["owner_id"] = owner_id
        response = self._session.post(
            url=f"{self._base_url}/custom/grant-dataset-access",
            json=payload,
            headers=self.authorize({}, True),
        )

        if response.status_code >= 400:
            logger.error("Failed to grant dataset access: %s", response.text)
            raise RuntimeError("Failed to grant Superset dataset access")
        logger.info("Superset dataset %s access granted", dataset_id)
