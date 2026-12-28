"""Stage 4: FastAPI Safe Query API + Built-in React Dashboard Server.

Exposes aggregate-only clinical cohort endpoints (never individual records) and
serves the compiled React + Tailwind frontend from `frontend/dist` so judges can
run everything with a single command.
"""
from __future__ import annotations

from contextlib import asynccontextmanager
import threading
from pathlib import Path
from typing import Any, AsyncIterator

import duckdb
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .bad_inputs import run_bad_input_suite
from .pipeline import get_full_audit_report
from .query import (
    CohortQueryRequest,
    answer_research_question,
    get_safe_catalog,
    query_cohort,
)


def create_app(db_path: Path, frontend_dist: Path | None = None) -> FastAPI:
    """Create the FastAPI application bound to a built clean DuckDB store."""
    con = duckdb.connect(str(db_path))
    db_lock = threading.Lock()

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        yield
        with db_lock:
            con.close()

    app = FastAPI(
        title="Mini Clinical Data Platform",
        description=(
            "Privacy-preserving clinical data pipeline and aggregate-only researcher "
            "Query API (k-anonymity threshold = 10)."
        ),
        version="1.0.0",
        lifespan=lifespan,
    )

    # Allow local Vite dev server during development
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:8000"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {"status": "ok", "database": db_path.name}

    @app.get("/api/research-question")
    def get_research_question() -> dict[str, Any]:
        with db_lock:
            return answer_research_question(con)

    @app.post("/api/query/cohort")
    def post_cohort_query(req: CohortQueryRequest) -> dict[str, Any]:
        with db_lock:
            try:
                return query_cohort(con, req)
            except Exception as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.get("/api/catalog")
    def get_catalog() -> dict[str, Any]:
        with db_lock:
            return get_safe_catalog(con)

    @app.get("/api/audit/summary")
    def get_audit_summary() -> dict[str, Any]:
        with db_lock:
            return get_full_audit_report(con)

    @app.post("/api/tests/break-pipeline")
    def post_break_pipeline() -> dict[str, Any]:
        # Runs in an isolated temporary folder + in-memory DuckDB so it never touches the main store
        return run_bad_input_suite()

    # Serve compiled React + Tailwind production bundle if available
    dist_dir = frontend_dist or (Path(__file__).resolve().parent.parent / "frontend" / "dist")
    if dist_dir.exists() and (dist_dir / "index.html").exists():
        assets_dir = dist_dir / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}")
        def serve_spa(full_path: str) -> Any:
            if full_path.startswith("api/"):
                return JSONResponse(status_code=404, content={"detail": "Not found"})
            candidate = dist_dir / full_path
            if full_path and candidate.exists() and candidate.is_file():
                return FileResponse(str(candidate))
            return FileResponse(str(dist_dir / "index.html"))

    return app
