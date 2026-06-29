import asyncio
import functools
import logging
import inspect
from typing import Type, Tuple, Union

logger = logging.getLogger("lexdocx.resilience")

# Monkey patch Groq SDK AsyncCompletions to fall back to alternative models on rate limit (429) or token size limit (413) errors
try:
    from groq.resources.chat.completions import AsyncCompletions
    _original_create = AsyncCompletions.create

    async def _patched_create(self, *args, **kwargs):
        model = kwargs.get("model")
        # Build the order of models to try
        models_to_try = [model]
        if model == "llama-3.3-70b-versatile":
            models_to_try.extend([
                "llama-3.1-8b-instant",
                "qwen/qwen3.6-27b",
                "meta-llama/llama-4-scout-17b-16e-instruct",
                "qwen/qwen3-32b"
            ])

        last_err = None
        for current_model in models_to_try:
            kwargs["model"] = current_model
            try:
                return await _original_create(self, *args, **kwargs)
            except Exception as e:
                last_err = e
                # Intercept rate limit (429) or token limit / request too large (413 / rate_limit_exceeded)
                is_rate_limit = (
                    "rate_limit" in str(e).lower()
                    or "429" in str(e)
                    or "413" in str(e)
                    or "too large" in str(e).lower()
                )
                if is_rate_limit:
                    logger.warning(
                        f"Groq rate/token limit hit for model {current_model}. "
                        f"Trying next fallback model in chain if available. Error: {e}"
                    )
                    continue
                # For any other error, raise immediately
                raise e
        
        # If all models in the fallback chain failed
        if last_err:
            raise last_err

    AsyncCompletions.create = _patched_create
    logger.info("Successfully monkey-patched AsyncCompletions.create with multi-model fallback chain.")
except Exception as patch_err:
    import sys
    print(f"Failed to apply Groq monkey patch: {patch_err}", file=sys.stderr)

def async_retry(
    max_attempts: int = 3,
    base_delay: float = 2.0,
    exceptions: Union[Type[Exception], Tuple[Type[Exception], ...]] = (Exception,)
):
    """
    Decorator for retrying asynchronous functions using exponential backoff.
    Delay formula: delay = base_delay ** attempt
    """
    def decorator(func):
        @functools.wraps(func)
        async def wrapper(*args, **kwargs):
            attempt = 1
            while True:
                try:
                    return await func(*args, **kwargs)
                except exceptions as err:
                    if attempt >= max_attempts:
                        logger.error(
                            f"Function {func.__name__} failed permanently after {max_attempts} attempts. "
                            f"Error: {str(err)}"
                        )
                        raise err
                    
                    delay = base_delay ** attempt
                    logger.warning(
                        f"Function {func.__name__} failed on attempt {attempt} (Error: {str(err)}). "
                        f"Retrying in {delay} seconds..."
                    )
                    await asyncio.sleep(delay)
                    attempt += 1
        return wrapper
    return decorator


class DiligenceProcessingError(Exception):
    """Exception raised when document processing fails permanently."""
    pass


def groq_retry(max_attempts: int = 4, base_delay: float = 2.0):
    """
    Decorator for retrying Groq API operations with exponential backoff.
    Catches RateLimitError, APITimeoutError, and TimeoutException.
    Respects Retry-After headers if available.
    Updates the DiligenceDocument status to 'Failed' on final failure.
    """
    import groq
    import httpx

    def decorator(func):
        @functools.wraps(func)
        async def wrapper(*args, **kwargs):
            # Inspect parameters to extract document_id and db session if present
            sig = inspect.signature(func)
            bound_args = sig.bind(*args, **kwargs)
            bound_args.apply_defaults()

            document_id = bound_args.arguments.get("document_id")
            db = bound_args.arguments.get("db")

            attempt = 1
            while True:
                try:
                    return await func(*args, **kwargs)
                except (groq.APIStatusError, groq.APITimeoutError, httpx.TimeoutException) as err:
                    if attempt >= max_attempts:
                        error_msg = str(err)
                        logger.error(
                            f"Groq operation {func.__name__} failed permanently after {max_attempts} attempts. "
                            f"Error: {error_msg}"
                        )
                        
                        # On final failure, set DiligenceDocument.status=Failed, log error_message
                        if document_id is not None:
                            from models.diligence import DiligenceDocument
                            
                            async def update_status(session):
                                stmt = update(DiligenceDocument).where(DiligenceDocument.id == document_id).values(
                                    status="Failed",
                                    error_message=error_msg
                                )
                                await session.execute(stmt)
                                await session.commit()
                            
                            if db is not None:
                                try:
                                    await update_status(db)
                                except Exception as db_err:
                                    logger.error(f"Failed to update document status to Failed: {db_err}")
                            else:
                                from models.clm import async_session
                                try:
                                    async with async_session() as session:
                                        await update_status(session)
                                except Exception as db_err:
                                    logger.error(f"Failed to update document status using new session: {db_err}")
                        
                        raise DiligenceProcessingError(error_msg) from err

                    # Backoff delay calculation: 2^attempt seconds (2, 4, 8, 16)
                    delay = base_delay ** attempt

                    # On RateLimitError: respect Retry-After header if present
                    if isinstance(err, groq.RateLimitError):
                        if hasattr(err, "response") and err.response is not None:
                            retry_after = err.response.headers.get("retry-after")
                            if retry_after:
                                try:
                                    delay = float(retry_after)
                                except ValueError:
                                    pass
                            else:
                                retry_after_ms = err.response.headers.get("retry-after-ms")
                                if retry_after_ms:
                                    try:
                                        delay = float(retry_after_ms) / 1000.0
                                    except ValueError:
                                        pass

                    logger.warning(
                        f"Groq operation {func.__name__} failed on attempt {attempt} (Error: {str(err)}). "
                        f"Retrying in {delay:.2f} seconds..."
                    )
                    await asyncio.sleep(delay)
                    attempt += 1
        return wrapper
    return decorator

