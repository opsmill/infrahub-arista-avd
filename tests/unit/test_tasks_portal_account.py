"""Tests for the Backstage portal account tasks in tasks.py."""

from typing import TYPE_CHECKING, Any
from unittest.mock import MagicMock

import pytest
from dotenv import dotenv_values

import tasks

if TYPE_CHECKING:
    from pathlib import Path


def test_init_secrets_adds_the_portal_password_once(tmp_path: Path) -> None:
    env_path = tmp_path / ".env"

    first = tasks._initialize_secrets(env_path)
    password = dotenv_values(env_path)["PORTAL_INFRAHUB_PASSWORD"]
    second = tasks._initialize_secrets(env_path)

    assert "PORTAL_INFRAHUB_PASSWORD" in first
    assert len(password or "") >= 40
    assert second == ()
    assert dotenv_values(env_path)["PORTAL_INFRAHUB_PASSWORD"] == password


def test_portal_password_is_not_required_by_compose() -> None:
    assert "PORTAL_INFRAHUB_PASSWORD" not in tasks.COMPOSE_REQUIRED_SECRET_NAMES
    assert "PORTAL_INFRAHUB_TOKEN" not in tasks.COMPOSE_REQUIRED_SECRET_NAMES


class _Peers:
    def __init__(self, ids: list[str]) -> None:
        self.peers = [MagicMock(id=peer_id) for peer_id in ids]
        self.added: list[Any] = []

    def fetch(self) -> None:
        return None

    def add(self, node: Any) -> None:
        self.added.append(node)


def _client(*, account_exists: bool, member_ids: list[str]) -> tuple[MagicMock, MagicMock, MagicMock]:
    account = MagicMock(id="account-1")
    group = MagicMock()
    group.members = _Peers(member_ids)
    client = MagicMock()

    def get(kind: Any, **_: Any) -> Any:
        if kind is tasks.CoreAccountSync:
            return account if account_exists else None
        return group

    client.get.side_effect = get
    client.create.return_value = account
    return client, account, group


def test_ensure_portal_account_creates_a_missing_account_and_adds_it_to_the_group() -> None:
    client, account, group = _client(account_exists=False, member_ids=[])

    created = tasks._ensure_portal_account(client, "secret-password")

    assert created is True
    client.create.assert_called_once()
    assert client.create.call_args.kwargs["name"] == tasks.PORTAL_ACCOUNT_NAME
    assert client.create.call_args.kwargs["password"] == "secret-password"  # noqa: S105
    account.save.assert_called_once()
    assert group.members.added == ["account-1"]
    group.save.assert_called_once()


def test_ensure_portal_account_changes_nothing_when_everything_exists() -> None:
    client, account, group = _client(account_exists=True, member_ids=["account-1"])

    created = tasks._ensure_portal_account(client, "secret-password")

    assert created is False
    client.create.assert_not_called()
    account.save.assert_not_called()
    group.save.assert_not_called()


def _context() -> MagicMock:
    ctx = MagicMock()
    ctx.cd.return_value.__enter__.return_value = None
    ctx.cd.return_value.__exit__.return_value = False
    return ctx


def test_init_portal_account_creates_a_token_only_when_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    env_path = tmp_path / ".env"
    env_path.write_text("PORTAL_INFRAHUB_PASSWORD=secret-password\nPORTAL_INFRAHUB_TOKEN=\n")
    monkeypatch.setattr(tasks, "ENV_FILE_PATH", env_path)
    monkeypatch.delenv("PORTAL_INFRAHUB_TOKEN", raising=False)
    monkeypatch.setenv("PORTAL_INFRAHUB_PASSWORD", "secret-password")
    monkeypatch.setattr(tasks, "_infrahub_client", MagicMock)
    monkeypatch.setattr(tasks, "_ensure_portal_account", lambda _client, _password: True)
    created_tokens: list[str] = []

    def create_token(password: str) -> str:
        created_tokens.append(password)
        return "generated-token-value"

    monkeypatch.setattr(tasks, "_create_portal_token", create_token)
    monkeypatch.setattr(tasks, "_portal_token_works", lambda value: value == "generated-token-value")
    monkeypatch.setattr(tasks.shutil, "which", lambda _name: None)

    tasks.init_portal_account.body(_context())
    tasks.init_portal_account.body(_context())

    assert created_tokens == ["secret-password"]
    assert dotenv_values(env_path)["PORTAL_INFRAHUB_TOKEN"] == "generated-token-value"  # noqa: S105
    assert "generated-token-value" not in capsys.readouterr().out
    assert "secret-password" not in capsys.readouterr().out


def test_init_portal_account_requires_the_password(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(tasks, "ENV_FILE_PATH", tmp_path / ".env")
    monkeypatch.delenv("PORTAL_INFRAHUB_PASSWORD", raising=False)

    with pytest.raises(tasks.Exit, match="init-secrets"):
        tasks.init_portal_account.body(_context())


def test_init_portal_account_replaces_a_token_infrahub_rejects(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env_path = tmp_path / ".env"
    env_path.write_text("PORTAL_INFRAHUB_PASSWORD=secret-password\nPORTAL_INFRAHUB_TOKEN=stale-value\n")
    monkeypatch.setattr(tasks, "ENV_FILE_PATH", env_path)
    monkeypatch.delenv("PORTAL_INFRAHUB_TOKEN", raising=False)
    monkeypatch.setenv("PORTAL_INFRAHUB_PASSWORD", "secret-password")
    monkeypatch.setattr(tasks, "_infrahub_client", MagicMock)
    monkeypatch.setattr(tasks, "_ensure_portal_account", lambda _client, _password: False)
    monkeypatch.setattr(tasks, "_portal_token_works", lambda value: value == "fresh-value")
    monkeypatch.setattr(tasks, "_create_portal_token", lambda _password: "fresh-value")
    monkeypatch.setattr(tasks.shutil, "which", lambda _name: None)

    tasks.init_portal_account.body(_context())

    assert dotenv_values(env_path)["PORTAL_INFRAHUB_TOKEN"] == "fresh-value"  # noqa: S105
