import asyncio
import logging

from contextlib import asynccontextmanager

import uvicorn

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

import config as cfg
import database as db
import catalog
import search
import ai


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s"
)

logging.getLogger("httpx").setLevel(logging.WARNING)

LOGGER = logging.getLogger("kinomind")

scheduler = AsyncIOScheduler()

background_tasks = set()

search_limit = asyncio.Semaphore(2)


def background(coroutine):
    task = asyncio.create_task(coroutine)

    background_tasks.add(task)

    task.add_done_callback(
        background_tasks.discard
    )


async def first_start():
    await asyncio.sleep(2)

    if cfg.AUTO_UPDATE:
        await catalog.update()

    if cfg.SEMANTIC:
        await catalog.index()


@asynccontextmanager
async def lifespan(app):
    db.initialize()

    if cfg.AUTO_UPDATE:
        scheduler.add_job(
            catalog.update,
            "interval",
            hours=cfg.UPDATE_HOURS,
            id="catalog_update",
            max_instances=1,
            coalesce=True
        )

    if cfg.SEMANTIC:
        scheduler.add_job(
            catalog.index,
            "interval",
            minutes=10,
            id="catalog_index",
            max_instances=1,
            coalesce=True
        )

    scheduler.start()

    background(first_start())

    LOGGER.info(
        "KinoMind AI %s запущен",
        cfg.VERSION
    )

    yield

    scheduler.shutdown(wait=False)

    for task in list(background_tasks):
        task.cancel()

    await asyncio.gather(
        *background_tasks,
        return_exceptions=True
    )


app = FastAPI(
    title="KinoMind AI",
    version=cfg.VERSION,
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cfg.ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"]
)


@app.get("/")
async def root():
    return {
        "name": "KinoMind AI",
        "version": cfg.VERSION,
        "plugin": "/kinomind.js",
        "status": "/api/status",
        "documentation": "/docs"
    }


@app.get("/kinomind.js")
async def plugin():
    return FileResponse(
        cfg.ROOT / "kinomind.js",
        media_type="application/javascript",
        headers={
            "Cache-Control": "no-cache, must-revalidate"
        }
    )


@app.get("/api/status")
async def status():
    return {
        "version": cfg.VERSION,
        "ollama": await ai.status(),
        "catalog": db.statistics(),
        "background": catalog.STATE,
        "last_update": db.get_meta("last_update"),
        "sources": {
            "cinemeta": cfg.CINEMETA,
            "tvmaze": cfg.TVMAZE,
            "tmdb": cfg.TMDB
        },
        "semantic": cfg.SEMANTIC,
        "automatic_updates": cfg.AUTO_UPDATE
    }


@app.post("/api/search")
async def search_movies(request: search.SearchRequest):
    if request.mode in ("auto", "similar"):
        if len(request.query.strip()) < 2:
            raise HTTPException(
                status_code=400,
                detail="Введите описание фильма"
            )

    if request.mode == "personal" and not request.favorites:
        raise HTTPException(
            status_code=400,
            detail="Добавьте фильмы в избранное KinoMind"
        )

    async with search_limit:
        try:
            return await search.run(request)

        except Exception:
            LOGGER.exception("Ошибка поискового движка")

            raise HTTPException(
                status_code=500,
                detail="Ошибка выполнения поиска"
            )


# ==========================================
# LOCAL LAMPA
# ==========================================

LAMPA_DIR = cfg.ROOT / "lampa"

if (LAMPA_DIR / "index.html").is_file():

    app.mount(
        "/lampa",
        StaticFiles(
            directory=str(LAMPA_DIR),
            html=True
        ),
        name="lampa"
    )

    LOGGER.info(
        "Локальная Lampa доступна по адресу /lampa/"
    )

else:

    LOGGER.warning(
        "Локальная сборка Lampa не найдена"
    )


@app.get("/tv")
async def open_lampa():

    return RedirectResponse(
        url="/lampa/"
    )


if __name__ == "__main__":
    uvicorn.run(
        "server:app",
        host=cfg.HOST,
        port=cfg.PORT,
        log_level="info"
    )
