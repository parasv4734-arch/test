import asyncio
from logging.config import fileConfig

from sqlalchemy import pool
from sqlalchemy.ext.asyncio import async_engine_from_config

from alembic import context

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Interpret the config file for Python logging.
# This line sets up loggers basically.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# add your model's MetaData object here
# for 'autogenerate' support
from models.clm import Base
import models.core
import models.cause_list
import models.diligence
import models.contracts


target_metadata = Base.metadata

def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)

    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    # Read DATABASE_URL from environment using decouple or os.environ
    import os
    from decouple import config as get_env
    
    # Check OS env first, then .env file via decouple
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        try:
            database_url = get_env("DATABASE_URL")
        except Exception:
            pass
    if not database_url:
        # Fallback to local sqlite path
        database_url = "sqlite+aiosqlite:///../prisma/dev.db"

    # Make sure we use a path relative to backend folder if SQLite
    if database_url.startswith("sqlite+aiosqlite:///"):
        # If absolute, keep it. If relative, adjust
        url_part = database_url[20:]
        if not os.path.isabs(url_part) and url_part.startswith("c:/") or url_part.startswith("C:/"):
            pass
        elif not os.path.isabs(url_part):
            # If it starts with relative path like prisma/dev.db or ../prisma/dev.db
            # we adjust it to be relative to backend folder
            pass
            
    configuration = config.get_section(config.config_ini_section) or {}
    configuration["sqlalchemy.url"] = database_url

    connectable = async_engine_from_config(
        configuration,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
