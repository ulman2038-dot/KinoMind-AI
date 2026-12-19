import asyncio
import logging

from datetime import datetime, timezone

import config as cfg
import database as db
import sources
import ai


LOGGER = logging.getLogger("kinomind.catalog")

UPDATE_LOCK = asyncio.Lock()
INDEX_LOCK = asyncio.Lock()

STATE = {
    "updating": False,
    "indexing": False,
    "imported": 0,
    "indexed_cycle": 0,
    "last_error": None
}


async def update():
    if UPDATE_LOCK.locked():
        return

    async with UPDATE_LOCK:
        STATE["updating"] = True
        STATE["last_error"] = None

        try:
            movies = await sources.current_catalog()

            await asyncio.to_thread(
                db.save_movies,
                movies
            )

            imported = len(movies)

            if cfg.CINEMETA:
                cursor = int(
                    db.get_meta("cinemeta_cursor", "0")
                )

                for _ in range(cfg.IMPORT_PAGES):
                    batch = await sources.collect([
                        sources.cinemeta_catalog(
                            "movie",
                            skip=cursor
                        ),
                        sources.cinemeta_catalog(
                            "tv",
                            skip=cursor
                        )
                    ])

                    if not batch:
                        cursor = 0
                        break

                    await asyncio.to_thread(
                        db.save_movies,
                        batch
                    )

                    imported += len(batch)
                    cursor += 100

                    db.set_meta(
                        "cinemeta_cursor",
                        cursor
                    )

                    await asyncio.sleep(1)

            if cfg.TVMAZE:
                page = int(
                    db.get_meta("tvmaze_cursor", "0")
                )

                for _ in range(cfg.TV_PAGES):
                    try:
                        batch = await sources.tvmaze_page(page)
                    except Exception:
                        break

                    if not batch:
                        break

                    await asyncio.to_thread(
                        db.save_movies,
                        batch
                    )

                    imported += len(batch)
                    page += 1

                    db.set_meta("tvmaze_cursor", page)

                    await asyncio.sleep(1)

            STATE["imported"] = imported

            if imported:
                db.set_meta(
                    "last_update",
                    datetime.now(timezone.utc).isoformat()
                )

            LOGGER.info(
                "Обработано карточек: %s",
                imported
            )

        except Exception as error:
            STATE["last_error"] = type(error).__name__

            LOGGER.exception(
                "Ошибка обновления каталога"
            )

        finally:
            STATE["updating"] = False


async def index():
    if not cfg.SEMANTIC:
        return

    if INDEX_LOCK.locked():
        return

    async with INDEX_LOCK:
        STATE["indexing"] = True
        STATE["indexed_cycle"] = 0

        try:
            pending = await asyncio.to_thread(
                db.pending_embeddings,
                cfg.EMBED_MAX
            )

            for position in range(
                0,
                len(pending),
                cfg.EMBED_BATCH
            ):
                batch = pending[
                    position:position + cfg.EMBED_BATCH
                ]

                vectors = await ai.embed([
                    item["text"]
                    for item in batch
                ])

                entries = [
                    (item["uid"], vector)
                    for item, vector in zip(batch, vectors)
                ]

                await asyncio.to_thread(
                    db.save_vectors,
                    entries
                )

                STATE["indexed_cycle"] += len(entries)

                await asyncio.sleep(0.5)

        except Exception as error:
            STATE["last_error"] = type(error).__name__

            LOGGER.warning(
                "Индексация приостановлена: %s",
                type(error).__name__
            )

        finally:
            STATE["indexing"] = False
