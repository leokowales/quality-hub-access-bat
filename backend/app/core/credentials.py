
import json
import hashlib

import keyring
from fastapi import HTTPException
from app.core.client_context import client_id, DEFAULT_CLIENT_ID


JIRA_CREDENTIALS_SERVICE = "QualityHub"
JIRA_CREDENTIALS_KEY = "jira_connection"


def _credential_key():
    identity = client_id()
    if identity == DEFAULT_CLIENT_ID:
        return JIRA_CREDENTIALS_KEY
    from app.core import database
    installation = hashlib.sha256(str(database.DATABASE_PATH.resolve()).encode('utf-8')).hexdigest()[:20]
    return f'{JIRA_CREDENTIALS_KEY}:{installation}:{identity}'


def salvar_credenciais_jira(url: str, email: str, token: str):
    credenciais = {
        "url": url.strip().rstrip("/"),
        "email": email.strip(),
        "token": token.strip(),
    }

    keyring.set_password(
        JIRA_CREDENTIALS_SERVICE,
        _credential_key(),
        json.dumps(credenciais),
    )


def obter_credenciais_jira():
    salvo = keyring.get_password(
        JIRA_CREDENTIALS_SERVICE,
        _credential_key(),
    )

    if not salvo:
        raise HTTPException(
            status_code=409,
            detail="Configure a conexão Jira deste cliente em Configurações > Integrações.",
        )

    try:
        credenciais = json.loads(salvo)
        return (
            credenciais["url"],
            credenciais["email"],
            credenciais["token"],
        )
    except (ValueError, KeyError, TypeError):
        raise HTTPException(
            status_code=500,
            detail="A conexão salva com o Jira está inválida.",
        )


def resumo_conexao_jira():
    try:
        url, email, _ = obter_credenciais_jira()
        return {"configurada": True, "url": url, "email": email}
    except HTTPException as erro:
        if erro.status_code == 409:
            return {"configurada": False, "url": None, "email": None}
        raise
    except Exception:
        raise HTTPException(503, 'Não foi possível acessar a conexão salva no cofre local.')


def desconectar_jira():
    try:
        if keyring.get_password(JIRA_CREDENTIALS_SERVICE, _credential_key()) is not None:
            keyring.delete_password(JIRA_CREDENTIALS_SERVICE, _credential_key())
    except Exception:
        raise HTTPException(503, 'Não foi possível remover a conexão do cofre local.')
    return {"configurada": False, "url": None, "email": None}
