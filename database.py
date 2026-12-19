import re
import json
import time
import sqlite3

import numpy as np

import config as cfg


def connect():
    db = sqlite3.connect(cfg.DATABASE, timeout=30)
    db.row_factory = sqlite3.Row
    return db


def initialize():
    with connect() as db:
        db.execute("PRAGMA journal_mode=WAL")

        db.executescript("""
            CREATE TABLE IF NOT EXISTS movies (
                uid TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                original_title TEXT,
                year INTEGER,
                media_type TEXT,
                overview TEXT,
                genres TEXT,
                rating REAL DEFAULT 0,
                release_date TEXT,
                payload TEXT NOT NULL,
                vector BLOB,
                vector_model TEXT,
                updated REAL
            );

            CREATE INDEX IF NOT EXISTS idx_movies_year
            ON movies(year);

            CREATE INDEX IF NOT EXISTS idx_movies_type
            ON movies(media_type);

            CREATE INDEX IF NOT EXISTS idx_movies_rating
            ON movies(rating);

            CREATE VIRTUAL TABLE IF NOT EXISTS movies_fts
            USING fts5(
                uid UNINDEXED,
                title,
                original_title,
                overview,
                genres,
                tokenize='unicode61'
            );

            CREATE TABLE IF NOT EXISTS cache (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                created REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS metadata (
                key TEXT PRIMARY KEY,
                value TEXT
            );
        """)


def save_movies(movies):
    if not movies:
        return

    with connect() as db:
        for movie in movies:
            uid = movie.get("uid")
            title = movie.get("title")

            if not uid or not title:
                continue

            genres = ", ".join(movie.get("genres") or [])
            overview = movie.get("overview") or ""
            original = movie.get("original_title") or title

            old = db.execute("""
                SELECT title, original_title, overview, genres
                FROM movies WHERE uid = ?
            """, (uid,)).fetchone()

            changed = not old or (
                old["title"] != title
                or old["original_title"] != original
                or old["overview"] != overview
                or old["genres"] != genres
            )

            db.execute("""
                INSERT INTO movies (
                    uid, title, original_title, year,
                    media_type, overview, genres,
                    rating, release_date, payload, updated
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(uid) DO UPDATE SET
                    title = excluded.title,
                    original_title = excluded.original_title,
                    year = excluded.year,
                    media_type = excluded.media_type,
                    overview = excluded.overview,
                    genres = excluded.genres,
                    rating = excluded.rating,
                    release_date = excluded.release_date,
                    payload = excluded.payload,
                    updated = excluded.updated
            """, (
                uid,
                title,
                original,
                movie.get("year"),
                movie.get("media_type"),
                overview,
                genres,
                movie.get("vote_average", 0),
                movie.get("release_date", ""),
                json.dumps(movie, ensure_ascii=False),
                time.time()
            ))

            if changed:
                db.execute("""
                    UPDATE movies
                    SET vector = NULL, vector_model = NULL
                    WHERE uid = ?
                """, (uid,))

                db.execute(
                    "DELETE FROM movies_fts WHERE uid = ?",
                    (uid,)
                )

                db.execute("""
                    INSERT INTO movies_fts (
                        uid, title, original_title,
                        overview, genres
                    ) VALUES (?, ?, ?, ?, ?)
                """, (
                    uid,
                    title,
                    original,
                    overview,
                    genres
                ))


def fulltext(query, limit=50):
    words = re.findall(
        r"[^\W_]{3,}",
        query.casefold(),
        re.UNICODE
    )

    if not words:
        return []

    expression = " OR ".join(
        '"' + word + '"'
        for word in words[:20]
    )

    with connect() as db:
        rows = db.execute("""
            SELECT movies.payload
            FROM movies_fts
            JOIN movies ON movies.uid = movies_fts.uid
            WHERE movies_fts MATCH ?
            ORDER BY bm25(movies_fts, 0, 5, 5, 1, 2)
            LIMIT ?
        """, (expression, limit)).fetchall()

    return [json.loads(row["payload"]) for row in rows]


def catalog(
    media_type="all",
    year_from=None,
    year_to=None,
    min_rating=0,
    sort="rating",
    limit=100
):
    conditions = ["rating >= ?"]
    values = [min_rating]

    if media_type in ("movie", "tv"):
        conditions.append("media_type = ?")
        values.append(media_type)

    if year_from:
        conditions.append("year >= ?")
        values.append(year_from)

    if year_to:
        conditions.append("year <= ?")
        values.append(year_to)

    order = {
        "new": "release_date DESC, year DESC",
        "rating": "rating DESC",
        "random": "RANDOM()",
        "updated": "updated DESC"
    }.get(sort, "rating DESC")

    sql = (
        "SELECT payload FROM movies WHERE "
        + " AND ".join(conditions)
        + " ORDER BY " + order
        + " LIMIT ?"
    )

    values.append(limit)

    with connect() as db:
        rows = db.execute(sql, values).fetchall()

    return [json.loads(row["payload"]) for row in rows]


def pending_embeddings(limit):
    with connect() as db:
        rows = db.execute("""
            SELECT uid, title, original_title, overview, genres
            FROM movies
            WHERE (
                vector IS NULL
                OR vector_model IS NULL
                OR vector_model != ?
            )
            AND length(overview) > 15
            ORDER BY updated DESC
            LIMIT ?
        """, (cfg.EMBED_MODEL, limit)).fetchall()

    return [
        {
            "uid": row["uid"],
            "text": "\n".join([
                row["title"],
                row["original_title"] or "",
                row["genres"] or "",
                row["overview"] or ""
            ])[:5000]
        }
        for row in rows
    ]


def save_vectors(entries):
    with connect() as db:
        for uid, vector in entries:
            array = np.asarray(vector, dtype=np.float32)

            norm = np.linalg.norm(array)

            if not np.isfinite(norm) or norm <= 0:
                continue

            array = array / norm

            db.execute("""
                UPDATE movies
                SET vector = ?, vector_model = ?
                WHERE uid = ?
            """, (
                array.tobytes(),
                cfg.EMBED_MODEL,
                uid
            ))


def semantic_search(vector, limit=50):
    query = np.asarray(vector, dtype=np.float32)
    norm = np.linalg.norm(query)

    if not np.isfinite(norm) or norm <= 0:
        return []

    query = query / norm

    matches = []

    with connect() as db:
        cursor = db.execute("""
            SELECT uid, vector
            FROM movies
            WHERE vector IS NOT NULL
            AND vector_model = ?
        """, (cfg.EMBED_MODEL,))

        while True:
            rows = cursor.fetchmany(1000)

            if not rows:
                break

            valid = []

            for row in rows:
                item = np.frombuffer(
                    row["vector"],
                    dtype=np.float32
                )

                if item.size == query.size:
                    valid.append((row["uid"], item))

            if not valid:
                continue

            matrix = np.stack([item[1] for item in valid])
            scores = matrix @ query

            for index, score in enumerate(scores):
                if score >= cfg.MIN_SCORE:
                    matches.append((
                        float(score),
                        valid[index][0]
                    ))

            matches.sort(reverse=True)
            matches = matches[:limit]

        result = []

        for score, uid in matches:
            row = db.execute(
                "SELECT payload FROM movies WHERE uid = ?",
                (uid,)
            ).fetchone()

            if row:
                movie = json.loads(row["payload"])
                movie["semantic_score"] = round(score, 4)
                result.append(movie)

    return result


def get_cache(key):
    with connect() as db:
        row = db.execute("""
            SELECT value, created FROM cache WHERE key = ?
        """, (key,)).fetchone()

    if not row:
        return None

    if time.time() - row["created"] > cfg.CACHE_TTL:
        return None

    return json.loads(row["value"])


def set_cache(key, value):
    with connect() as db:
        db.execute("""
            INSERT OR REPLACE INTO cache VALUES (?, ?, ?)
        """, (
            key,
            json.dumps(value, ensure_ascii=False),
            time.time()
        ))

        db.execute("""
            DELETE FROM cache
            WHERE created < ?
        """, (time.time() - cfg.CACHE_TTL,))

        db.execute("""
            DELETE FROM cache
            WHERE key NOT IN (
                SELECT key FROM cache
                ORDER BY created DESC
                LIMIT ?
            )
        """, (cfg.CACHE_SIZE,))


def set_meta(key, value):
    with connect() as db:
        db.execute("""
            INSERT OR REPLACE INTO metadata VALUES (?, ?)
        """, (key, str(value)))


def get_meta(key, default=""):
    with connect() as db:
        row = db.execute("""
            SELECT value FROM metadata WHERE key = ?
        """, (key,)).fetchone()

    return row["value"] if row else default


def statistics():
    with connect() as db:
        row = db.execute("""
            SELECT
                COUNT(*) AS total,
                COUNT(CASE WHEN media_type = 'movie' THEN 1 END)
                    AS movies,
                COUNT(CASE WHEN media_type = 'tv' THEN 1 END)
                    AS series,
                COUNT(CASE WHEN vector_model = ? THEN 1 END)
                    AS indexed
            FROM movies
        """, (cfg.EMBED_MODEL,)).fetchone()

    return dict(row)
