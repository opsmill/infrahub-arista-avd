"""Infrahub API client for the Service Catalog."""

from typing import Any

import httpx
from infrahub_sdk import Config, InfrahubClientSync
from infrahub_sdk.exceptions import ServerNotReachableError, ServerNotResponsiveError


class InfrahubAPIError(Exception):
    """Base exception for Infrahub API errors."""


class InfrahubConnectionError(InfrahubAPIError):
    """Exception raised when connection to Infrahub fails."""


class InfrahubHTTPError(InfrahubAPIError):
    """Exception raised for HTTP errors from Infrahub."""

    def __init__(self, message: str, status_code: int, response_text: str = ""):
        super().__init__(message)
        self.status_code = status_code
        self.response_text = response_text


class InfrahubGraphQLError(InfrahubAPIError):
    """Exception raised for GraphQL errors from Infrahub."""

    def __init__(self, message: str, errors: list[dict[str, Any]]):
        super().__init__(message)
        self.errors = errors


class InfrahubClient:
    """Client for interacting with the Infrahub API using the official SDK."""

    def __init__(
        self,
        base_url: str,
        api_token: str | None = None,
        timeout: int = 60,
        ui_url: str | None = None,
        username: str | None = None,
        password: str | None = None,
    ):
        """Create a client that uses an API token or, without one, a username and password.

        With a username and password, every request runs with that account's
        permissions in Infrahub.
        """
        self.base_url = base_url.rstrip("/")
        self.ui_url = (ui_url or base_url).rstrip("/")
        self.api_token = api_token
        self.username = username
        self.timeout = timeout

        if api_token:
            config = Config(timeout=timeout, api_token=api_token)
        elif username and password:
            config = Config(timeout=timeout, username=username, password=password)
        else:
            config = Config(timeout=timeout)
        self._client = InfrahubClientSync(address=base_url, config=config)

    def sign_in(self) -> None:
        """Check the username and password by signing in to Infrahub.

        Raises:
            InfrahubHTTPError: If Infrahub rejects the credentials.
            InfrahubConnectionError: If Infrahub cannot be reached.
        """
        try:
            self._client.login()
        except httpx.HTTPStatusError as exc:
            status = exc.response.status_code
            message = (
                "Incorrect username or password." if status in {401, 403, 422} else "Infrahub refused the sign-in."
            )
            raise InfrahubHTTPError(message, status, exc.response.text) from exc
        except (httpx.HTTPError, ServerNotReachableError, ServerNotResponsiveError) as exc:
            raise InfrahubConnectionError(f"Could not reach Infrahub at {self.base_url}.") from exc

    def get_branches(self) -> list[dict[str, Any]]:
        """Fetch all branches from Infrahub."""
        try:
            branches_dict = self._client.branch.all()
            branches = []
            for branch_name, branch_data in branches_dict.items():
                branches.append(
                    {
                        "name": branch_name,
                        "id": branch_data.id,
                        "is_default": branch_data.is_default,
                        "sync_with_git": branch_data.sync_with_git,
                    }
                )
            return branches
        except Exception as e:
            raise InfrahubConnectionError(f"Failed to fetch branches: {e!s}")

    def execute_graphql(
        self,
        query: str,
        variables: dict[str, Any] | None = None,
        branch: str = "main",
    ) -> dict[str, Any]:
        """Execute a GraphQL query or mutation."""
        try:
            result = self._client.execute_graphql(query=query, variables=variables, branch_name=branch)
            return result
        except Exception as e:
            raise InfrahubGraphQLError(f"GraphQL error: {e!s}", [])

    def get_fabrics(self, branch: str = "main") -> list[dict[str, Any]]:
        """Fetch NetworkFabric objects."""
        try:
            query = """
            query GetFabrics {
                NetworkFabric {
                    edges {
                        node {
                            id
                            display_label
                            name { value }
                        }
                    }
                }
            }
            """
            result = self.execute_graphql(query, branch=branch)
            fabrics = []
            for edge in result.get("NetworkFabric", {}).get("edges", []):
                node = edge["node"]
                fabrics.append(
                    {
                        "id": node.get("id"),
                        "name": {"value": node.get("name", {}).get("value")},
                        "display_label": node.get("display_label"),
                    }
                )
            return fabrics
        except Exception as e:
            raise InfrahubAPIError(f"Failed to fetch fabrics: {e!s}")

    def get_organizations(self, branch: str = "main") -> list[dict[str, Any]]:
        """Fetch OrganizationGeneric objects."""
        try:
            query = """
            query GetOrganizations {
                OrganizationGeneric {
                    edges {
                        node {
                            id
                            display_label
                            __typename
                        }
                    }
                }
            }
            """
            result = self.execute_graphql(query, branch=branch)
            organizations = []
            for edge in result.get("OrganizationGeneric", {}).get("edges", []):
                node = edge["node"]
                organizations.append(
                    {
                        "id": node.get("id"),
                        "display_label": node.get("display_label"),
                        "type": node.get("__typename"),
                    }
                )
            return organizations
        except Exception as e:
            raise InfrahubAPIError(f"Failed to fetch organizations: {e!s}")

    def create_branch(self, branch_name: str, sync_with_git: bool = False) -> dict[str, Any]:
        """Create a new branch in Infrahub, or return it if it already exists."""
        try:
            branch = self._client.branch.create(branch_name=branch_name, sync_with_git=sync_with_git)
            return {
                "name": branch.name,
                "id": branch.id,
                "is_default": branch.is_default,
            }
        except Exception as e:
            if "already exists" in str(e):
                branches = self._client.branch.all()
                if branch_name in branches:
                    branch = branches[branch_name]
                    return {
                        "name": branch.name,
                        "id": branch.id,
                        "is_default": branch.is_default,
                    }
            raise InfrahubAPIError(f"Failed to create branch: {e!s}")

    def create_proposed_change(
        self, branch: str, name: str, description: str, destination_branch: str = "main"
    ) -> dict[str, Any]:
        """Create a proposed change for a branch."""
        try:
            pc = self._client.create(
                kind="CoreProposedChange",
                branch=branch,
                name=name,
                description=description,
                source_branch=branch,
                destination_branch=destination_branch,
            )
            pc.save(allow_upsert=True)
            return {"id": pc.id, "name": name}
        except Exception as e:
            raise InfrahubAPIError(f"Failed to create proposed change: {e!s}")

    def get_proposed_change_url(self, pc_id: str) -> str:
        """Get the URL for a proposed change."""
        return f"{self.ui_url}/proposed-changes/{pc_id}"

    def get_tenants(self, branch: str = "main") -> list[dict[str, Any]]:
        """Fetch EvpnTenant objects."""
        query = """
        query { EvpnTenant { edges { node {
            id display_label name { value } mac_vrf_vni_base { value }
            fabrics { edges { node { id name { value } } } }
        } } } }
        """
        result = self.execute_graphql(query, branch=branch)
        return [e["node"] for e in result.get("EvpnTenant", {}).get("edges", [])]

    def get_vrfs(self, branch: str = "main") -> list[dict[str, Any]]:
        """Fetch IpamVRF objects."""
        query = """
        query { IpamVRF { edges { node {
            id display_label name { value } vrf_vni { value }
            tenant { node { id name { value } } }
        } } } }
        """
        result = self.execute_graphql(query, branch=branch)
        return [e["node"] for e in result.get("IpamVRF", {}).get("edges", [])]

    def get_vlans(self, branch: str = "main") -> list[dict[str, Any]]:
        """Fetch IpamVLAN objects."""
        query = """
        query { IpamVLAN { edges { node {
            id display_label name { value } vlan_id { value }
            l2domain { node { id name { value } } }
        } } } }
        """
        result = self.execute_graphql(query, branch=branch)
        return [e["node"] for e in result.get("IpamVLAN", {}).get("edges", [])]

    def get_l2domains(self, branch: str = "main") -> list[dict[str, Any]]:
        """Fetch IpamL2Domain objects."""
        query = """
        query { IpamL2Domain { edges { node { id display_label name { value } } } } }
        """
        result = self.execute_graphql(query, branch=branch)
        return [e["node"] for e in result.get("IpamL2Domain", {}).get("edges", [])]

    def submit_generator(self, name: str, branch: str, *, target_ids: list[str] | None = None) -> str | None:
        """Submit a generator with the current account and return its task ID."""
        definitions = self.execute_graphql(
            """query($name: String!) {
                CoreGeneratorDefinition(name__value: $name) { edges { node { id } } }
            }""",
            {"name": name},
            branch=branch,
        )
        edges = definitions.get("CoreGeneratorDefinition", {}).get("edges", [])
        if not edges:
            raise InfrahubAPIError(f"Generator '{name}' not found.")

        result = self.execute_graphql(
            """mutation($id: String!, $nodes: [String!]) {
                CoreGeneratorDefinitionRun(wait_until_completion: false, data: {id: $id, nodes: $nodes}) {
                    ok
                    task { id }
                }
            }""",
            {"id": edges[0]["node"]["id"], "nodes": target_ids or []},
            branch=branch,
        )
        run = result.get("CoreGeneratorDefinitionRun") or {}
        if not run.get("ok"):
            raise InfrahubAPIError(f"Infrahub rejected '{name}'.")
        return (run.get("task") or {}).get("id")

    def run_avd_pipeline(self, branch: str = "main") -> dict[str, bool]:
        """Submit the AVD generator requests for the existing tenant workflow."""
        results = {}
        for step, generator in (
            ("hostvars", "generate-avd-device-hostvar"),
            ("structured_config", "generate-avd-device-structured-config"),
        ):
            try:
                self.submit_generator(generator, branch)
                results[step] = True
            except InfrahubAPIError:
                results[step] = False
        return results
