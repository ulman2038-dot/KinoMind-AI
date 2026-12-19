import re
import html
import asyncio
import logging

from datetime import date
from urllib.parse import quote

import httpx

import config as cfg


LOGGER = logging.getLogger("kinomind.sources")

CINEMETA = "https://v3-cinemeta.strem.io"
TVMAZE = "https://api.tvmaze.com"
TMDB = "https://api.themoviedb.org/3"

LIMIT = asyncio.Semaphore(cfg.HTTP_CONCURRENCY)


async def fetch(url, params=None):
    async with LIMIT:
        async with httpx.AsyncClient(
            timeout=cfg.HTTP_TIMEOUT,
            follow_redirects=True,
            headers={
                "User-Agent": "KinoMindAI/1.0"
            }
        ) as client:
            response = await client.get(
                url,
                params=params
            )

            response.raise_for_status()

            return response.json()


def clean(value):
    return html.unescape(
        re.sub(r"<[^>]+>", " ", value or "")
    ).strip()


def year(value):
    match = re.search(
        r"\b(18|19|20|21)\d{2}\b",
        str(value or "")
    )

    return int(match.group()) if match else None


def rating(value):
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0


def cinemeta_movie(item):
    imdb = item.get("imdb_id") or item.get("id")

    if not imdb or not str(imdb).startswith("tt"):
        return None

    title = item.get("name") or item.get("title")

    if not title:
        return None

    media_type = (
        "tv"
        if item.get("type") == "series"
        else "movie"
    )

    released = str(
        item.get("released") or ""
    )[:10]

    return {
        "uid": "imdb:" + imdb,
        "source": "cinemeta",
        "imdb_id": imdb,
        "title": title,
        "original_title": title,
        "name": title,
        "year": year(
            item.get("releaseInfo")
            or item.get("year")
            or released
        ),
        "media_type": media_type,
        "overview": clean(item.get("description")),
        "release_date": released,
        "poster": item.get("poster"),
        "background": item.get("background"),
        "genres": item.get("genres") or [],
        "cast": item.get("cast") or [],
        "director": item.get("director") or [],
        "vote_average": rating(item.get("imdbRating"))
    }


def tvmaze_movie(item):
    imdb = (item.get("externals") or {}).get("imdb")
    image = item.get("image") or {}

    return {
        "uid": (
            "imdb:" + imdb
            if imdb
            else "tvmaze:" + str(item["id"])
        ),
        "source": "tvmaze",
        "tvmaze_id": item["id"],
        "imdb_id": imdb,
        "title": item.get("name"),
        "name": item.get("name"),
        "original_title": item.get("name"),
        "year": year(item.get("premiered")),
        "release_date": item.get("premiered") or "",
        "media_type": "tv",
        "overview": clean(item.get("summary")),
        "genres": item.get("genres") or [],
        "poster": image.get("original") or image.get("medium"),
        "vote_average": rating(
            (item.get("rating") or {}).get("average")
        )
    }


def tmdb_movie(item, media_type):
    title = item.get("title") or item.get("name")

    released = (
        item.get("release_date")
        or item.get("first_air_date")
        or ""
    )

    poster = item.get("poster_path")

    return {
        **item,
        "uid": f"tmdb:{media_type}:{item['id']}",
        "source": "tmdb",
        "tmdb_id": item["id"],
        "title": title,
        "original_title": (
            item.get("original_title")
            or item.get("original_name")
            or title
        ),
        "year": year(released),
        "release_date": released,
        "media_type": media_type,
        "genres": [
            genre["name"]
            for genre in item.get("genres", [])
            if isinstance(genre, dict) and "name" in genre
        ],
        "poster": (
            "https://image.tmdb.org/t/p/w500" + poster
            if poster else None
        )
    }


async def cinemeta_catalog(media_type, skip=0, query=None):
    if not cfg.CINEMETA:
        return []

    kind = "series" if media_type == "tv" else "movie"

    if query:
        extra = "search=" + quote(query, safe="")
    else:
        extra = "skip=" + str(skip)

    url = f"{CINEMETA}/catalog/{kind}/top/{extra}.json"

    data = await fetch(url)

    return [
        movie
        for item in data.get("metas", [])
        if (movie := cinemeta_movie(item))
    ]


async def cinemeta_details(imdb, media_type):
    if not re.fullmatch(r"tt\d+", imdb or ""):
        return None

    kind = "series" if media_type == "tv" else "movie"

    data = await fetch(
        f"{CINEMETA}/meta/{kind}/{imdb}.json"
    )

    return cinemeta_movie(data.get("meta", {}))


async def tvmaze_search(query):
    if not cfg.TVMAZE:
        return []

    data = await fetch(
        TVMAZE + "/search/shows",
        {"q": query}
    )

    return [
        tvmaze_movie(item["show"])
        for item in data
        if item.get("show")
    ]


async def tvmaze_page(page):
    if not cfg.TVMAZE:
        return []

    data = await fetch(
        TVMAZE + "/shows",
        {"page": page}
    )

    return [tvmaze_movie(item) for item in data]


async def tvmaze_schedule():
    if not cfg.TVMAZE:
        return []

    data = await fetch(
        TVMAZE + "/schedule",
        {
            "date": date.today().isoformat(),
            "country": "US"
        }
    )

    return [
        tvmaze_movie(item["show"])
        for item in data
        if item.get("show")
    ]


async def tmdb_catalog(
    media_type,
    category="popular",
    page=1,
    query=None
):
    if not cfg.TMDB:
        return []

    params = {
        "api_key": cfg.TMDB_KEY,
        "language": cfg.LANGUAGE,
        "page": page
    }

    if query:
        endpoint = "search/" + media_type

        params["query"] = query
        params["include_adult"] = "false"

    elif category == "trending":
        endpoint = f"trending/{media_type}/week"

    else:
        endpoint = f"{media_type}/{category}"

    data = await fetch(
        TMDB + "/" + endpoint,
        params
    )

    return [
        tmdb_movie(item, media_type)
        for item in data.get("results", [])
    ]


async def web_search(query):
    if not cfg.SEARXNG:
        return []

    data = await fetch(
        cfg.SEARXNG_URL + "/search",
        {
            "q": query + " film movie",
            "format": "json",
            "categories": "general"
        }
    )

    return [
        {
            "title": item.get("title", ""),
            "description": item.get("content", "")[:400]
        }
        for item in data.get("results", [])[:8]
    ]


async def collect(tasks):
    if not tasks:
        return []

    responses = await asyncio.gather(
        *tasks,
        return_exceptions=True
    )

    movies = []

    for response in responses:
        if isinstance(response, Exception):
            LOGGER.warning(
                "Источник недоступен: %s",
                type(response).__name__
            )
            continue

        if isinstance(response, list):
            movies.extend(response)

    return movies


async def search_titles(titles, media_type="all"):
    tasks = []

    titles = list(dict.fromkeys(
        title.strip()
        for title in titles
        if title and title.strip()
    ))[:5]

    types = (
        ["movie", "tv"]
        if media_type == "all"
        else [media_type]
    )

    for title in titles:
        for kind in types:
            if cfg.CINEMETA:
                tasks.append(
                    cinemeta_catalog(kind, query=title)
                )

            if cfg.TMDB:
                tasks.append(
                    tmdb_catalog(kind, query=title)
                )

        if cfg.TVMAZE and "tv" in types:
            tasks.append(tvmaze_search(title))

    return await collect(tasks)


async def current_catalog():
    tasks = []

    if cfg.CINEMETA:
        tasks.extend([
            cinemeta_catalog("movie"),
            cinemeta_catalog("tv")
        ])

    if cfg.TVMAZE:
        tasks.append(tvmaze_schedule())

    if cfg.TMDB:
        tasks.extend([
            tmdb_catalog("movie", "now_playing"),
            tmdb_catalog("movie", "upcoming"),
            tmdb_catalog("movie", "trending"),
            tmdb_catalog("tv", "on_the_air"),
            tmdb_catalog("tv", "trending")
        ])

    return await collect(tasks)
