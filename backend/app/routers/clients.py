"""Client catalog owned by this local installation; no arbitrary database paths."""
from datetime import datetime, timezone
from pathlib import Path
import sqlite3
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, field_validator

from app.core import database
from app.core.client_context import CLIENT_CONTEXT, DEFAULT_CLIENT_ID

router = APIRouter(prefix='/clients', tags=['Clientes'])


class ClientName(BaseModel):
    nome: str = Field(min_length=1, max_length=120)

    @field_validator('nome')
    @classmethod
    def valid_name(cls, value):
        value = value.strip()
        if not value or any(ord(char) < 32 for char in value):
            raise ValueError('Informe um nome de cliente válido.')
        return value


def resolve_database(identity: str) -> Path:
    with database.conectar_banco(principal=True) as db:
        row = db.execute('SELECT id FROM clientes WHERE id=?', (identity,)).fetchone()
    if not row:
        raise HTTPException(404, 'Cliente não encontrado nesta instalação.')
    if identity == DEFAULT_CLIENT_ID:
        return database.DATABASE_PATH
    # Created IDs are UUIDs, never user-provided paths.
    try:
        from uuid import UUID
        if str(UUID(identity)) != identity:
            raise ValueError()
    except ValueError:
        raise HTTPException(409, 'Identificador de cliente inválido.')
    target = database.DATABASE_PATH.parent / 'clients' / identity / 'qualityhub.db'
    parent = database.DATABASE_PATH.parent.resolve()
    if not target.resolve().is_relative_to(parent) or target.is_symlink() or target.parent.is_symlink():
        raise HTTPException(409, 'O caminho dos dados do cliente não é válido.')
    if not target.is_file():
        raise HTTPException(409, 'Banco do cliente ausente. Preserve os arquivos e restaure a cópia de segurança; não recrie o cliente.')
    return target


@router.get('')
def list_clients():
    with database.conectar_banco(principal=True) as db:
        return [dict(row) for row in db.execute(
            'SELECT id,nome FROM clientes ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END,nome COLLATE NOCASE',
            (DEFAULT_CLIENT_ID,))]


@router.post('', status_code=201)
def create_client(payload: ClientName):
    identity = str(uuid4())
    try:
        with database.conectar_banco(principal=True) as db:
            db.execute('BEGIN IMMEDIATE')
            db.execute('INSERT INTO clientes VALUES (?,?,?)', (
                identity, payload.nome, datetime.now(timezone.utc).isoformat()))
            path = database.DATABASE_PATH.parent / 'clients' / identity / 'qualityhub.db'
            if not path.resolve().is_relative_to(database.DATABASE_PATH.parent.resolve()):
                raise HTTPException(409, 'O caminho dos dados do cliente não é válido.')
            context = CLIENT_CONTEXT.set((identity, path))
            try:
                database.inicializar_banco()
            finally:
                CLIENT_CONTEXT.reset(context)
    except sqlite3.IntegrityError:
        raise HTTPException(409, 'Já existe um cliente com esse nome.')
    return {'id': identity, 'nome': payload.nome}


@router.patch('/{identity}')
def rename_client(identity: str, payload: ClientName):
    resolve_database(identity)
    try:
        with database.conectar_banco(principal=True) as db:
            db.execute('UPDATE clientes SET nome=? WHERE id=?', (payload.nome, identity))
    except sqlite3.IntegrityError:
        raise HTTPException(409, 'Já existe um cliente com esse nome.')
    return {'id': identity, 'nome': payload.nome}
