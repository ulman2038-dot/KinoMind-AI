import re
import json
import random
import asyncio
import hashlib
import logging

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

import config as cfg
import database as db
import sources
import ai


LOGGER = logging.getLogger("kinomind.search")


class SearchRequest(BaseModel):
    query: str = Field(
        default="",
        max_length=1500
    )

    media_type: Literal["all", "movie", "tv"] = "all"

    mode: Literal[
        "auto",
        "new",
        "trending",
        "upcoming",
        "random",
        "similar",
        "personal"
    ] = "auto"

    limit: int = Field(default=12, ge=1, le=30)

    year_from: int | None = Field(
        default=None,
        ge=1870,
        le=2200
    )

    year_to: int | None = Field(
        default=None,
        ge=1870,
        le=2200
    )

    min_rating: float = Field(default=0, ge=0, le=10)

    favorites: list[str] = Field(
        default_factory=list,
        max_length=50
    )

    excluded: list[str] = Field(
        default_factory=list,
        max_length=500
    )


def normalize(value):
    return re.sub(
        r"[\W_]+",
        "",
        (value or "").casefold().replace("ё", "е")
    )


def deduplicate(movies):
    result = {}

    for movie in movies:
        if not movie.get("title"):
            continue

        key = (
            movie.get("media_type"),
            normalize(
                movie.get("original_title")
                or movie.get("title")
            ),
            movie.get("year")
        )

        previous = result.get(key)

        if not previous:
            result[key] = movie
            continue

        if (
            movie.get("tmdb_id")
            and not previous.get("tmdb_id")
        ):
            result[key] = movie

        elif (
            len(movie.get("overview") or "")
            > len(previous.get("overview") or "")
            and not previous.get("tmdb_id")
        ):
            result[key] = movie

    return list(result.values())


def apply_filters(movies, request, plan):
    media_type = request.media_type

    if media_type == "all":
        media_type = plan.media_type

    year_from = request.year_from or plan.year_from
    year_to = request.year_to or plan.year_to

    minimum = max(
        request.min_rating,
        plan.min_rating
    )

    excluded = {
        normalize(item)
        for item in request.excluded
    }

    today = date.today().isoformat()

    results = []

    for movie in movies:
        if (
            media_type != "all"
            and movie.get("media_type") != media_type
        ):
            continue

        year = movie.get("year")

        if year_from and (not year or year < year_from):
            continue

        if year_to and (not year or year > year_to):
            continue

        if float(movie.get("vote_average") or 0) < minimum:
            continue

        if (
            normalize(movie.get("title")) in excluded
            or normalize(movie.get("original_title")) in excluded
        ):
            continue

        released = movie.get("release_date") or ""

        if plan.intent == "upcoming":
            if not released or released <= today:
                continue

        elif plan.intent == "new":
            if not released or released > today:
                continue

        results.append(movie)

    return results


async def run(request):
    query = request.query.strip()

    if request.mode == "personal" and request.favorites:
        query = (
            "Подбери фильмы на основе моих предпочтений: "
            + ", ".join(request.favorites[:25])
        )

    limit = min(request.limit, cfg.MAX_RESULTS)

    cache_input = {
        "request": request.model_dump(),
        "date": date.today().isoformat(),
        "model": cfg.MODEL,
        "version": cfg.VERSION,
        "catalog": db.get_meta("last_update")
    }

    key = hashlib.sha256(
        json.dumps(
            cache_input,
            ensure_ascii=False,
            sort_keys=True
        ).encode()
    ).hexdigest()

    if request.mode != "random":
        cached = db.get_cache(key)

        if cached:
            cached["cached"] = True
            return cached

    plan = ai.SearchPlan(
        media_type=request.media_type,
        keywords_ru=query
    )

    warnings = []

    if request.mode in ("auto", "similar", "personal"):
        try:
            plan = await ai.plan(
                query,
                request.media_type
            )
        except Exception:
            warnings.append(
                "AI-планировщик недоступен"
            )

    if request.mode in ("new", "trending", "upcoming"):
        plan.intent = request.mode

    if request.mode == "similar":
        plan.intent = "similar"

    if (
        plan.intent == "new"
        and not plan.year_from
        and not request.year_from
    ):
        plan.year_from = date.today().year - 1

    candidates = []

    if plan.intent in ("new", "trending", "upcoming"):
        fresh = await sources.current_catalog()

        candidates.extend(fresh)

        if fresh:
            await asyncio.to_thread(
                db.save_movies,
                fresh
            )

    if request.mode in ("auto", "similar", "personal"):
        titles = [
            item.title
            for item in plan.candidates
        ]

        if not titles and len(query) <= 100:
            titles.append(query)

        if titles:
            online = await sources.search_titles(
                titles,
                plan.media_type
            )

            candidates.extend(online)

            if online:
                await asyncio.to_thread(
                    db.save_movies,
                    online
                )

    if cfg.FULLTEXT and query:
        for text in [
            query,
            plan.keywords_ru,
            plan.keywords_en
        ]:
            if text:
                candidates.extend(
                    await asyncio.to_thread(
                        db.fulltext,
                        text,
                        40
                    )
                )

    if cfg.SEMANTIC and query:
        try:
            vector = await ai.embed([
                " ".join([
                    query,
                    plan.keywords_en,
                    plan.keywords_ru
                ])
            ])

            semantic = await asyncio.to_thread(
                db.semantic_search,
                vector[0],
                50
            )

            candidates = semantic + candidates

        except Exception:
            warnings.append(
                "Семантический поиск недоступен"
            )

    sort = "rating"

    if plan.intent in ("new", "upcoming"):
        sort = "new"

    if request.mode == "random":
        sort = "random"

    if (
        plan.intent != "identify"
        or not candidates
    ):
        local = await asyncio.to_thread(
            db.catalog,
            request.media_type,
            request.year_from or plan.year_from,
            request.year_to or plan.year_to,
            request.min_rating,
            sort,
            150
        )

        candidates.extend(local)

    enrichment = [
        movie
        for movie in candidates
        if (
            movie.get("source") == "cinemeta"
            and not movie.get("overview")
            and movie.get("imdb_id")
        )
    ][:8]

    if enrichment:
        details = await asyncio.gather(
            *[
                sources.cinemeta_details(
                    movie["imdb_id"],
                    movie["media_type"]
                )
                for movie in enrichment
            ],
            return_exceptions=True
        )

        enriched = [
            item
            for item in details
            if isinstance(item, dict)
        ]

        if enriched:
            await asyncio.to_thread(
                db.save_movies,
                enriched
            )

            candidates = enriched + candidates

    candidates = deduplicate(candidates)

    candidates = apply_filters(
        candidates,
        request,
        plan
    )

    if plan.intent == "new":
        candidates.sort(
            key=lambda item: item.get("release_date") or "",
            reverse=True
        )

    if plan.intent == "upcoming":
        candidates.sort(
            key=lambda item: item.get("release_date") or ""
        )

    if request.mode == "random":
        random.shuffle(candidates)

    clarification = ""

    use_rerank = (
        cfg.RERANK
        and query
        and candidates
        and request.mode not in (
            "random",
            "trending",
            "new",
            "upcoming"
        )
    )

    if use_rerank:
        try:
            ranked, clarification = await ai.rerank(
                query,
                candidates[:cfg.MAX_CANDIDATES],
                limit
            )

            candidates = ranked

        except Exception:
            warnings.append(
                "AI-сортировка недоступна"
            )

    results = candidates[:limit]

    response = {
        "mode": plan.intent,
        "results": results,
        "total_results": len(results),
        "clarification": clarification,
        "warnings": warnings,
        "cached": False
    }

    if results and request.mode != "random" and not warnings:
        db.set_cache(key, response)

    return response
