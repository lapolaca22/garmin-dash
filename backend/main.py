from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from garminconnect import Garmin
from pydantic import BaseModel
from dotenv import load_dotenv
import os
import shutil

load_dotenv()  # no-op when env vars are already set (e.g. on Vercel)

# In production set GARMIN_TOKEN_DIR=/tmp/garmin_tokens via Vercel env vars.
# Locally it defaults to backend/garmin_tokens/ (gitignored).
TOKEN_DIR = os.getenv(
    "GARMIN_TOKEN_DIR",
    os.path.join(os.path.dirname(__file__), "garmin_tokens"),
)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _seed_tokens_from_env():
    """
    Write GARMIN_OAUTH1_JSON / GARMIN_OAUTH2_JSON env vars to TOKEN_DIR.
    This lets you pre-populate tokens on Vercel without doing a fresh SSO login:
      1. Log in once locally, copy the contents of garmin_tokens/*.json
      2. Paste each file's JSON as the corresponding Vercel env var
    Tokens are written on every cold start so they survive /tmp resets.
    """
    oauth1 = os.getenv("GARMIN_OAUTH1_JSON")
    oauth2 = os.getenv("GARMIN_OAUTH2_JSON")
    if oauth1 and oauth2:
        os.makedirs(TOKEN_DIR, exist_ok=True)
        with open(os.path.join(TOKEN_DIR, "oauth1_token.json"), "w") as f:
            f.write(oauth1)
        with open(os.path.join(TOKEN_DIR, "oauth2_token.json"), "w") as f:
            f.write(oauth2)


_seed_tokens_from_env()  # runs once at module load (cold start)


def _tokens_exist():
    return (
        os.path.exists(os.path.join(TOKEN_DIR, "oauth1_token.json"))
        and os.path.exists(os.path.join(TOKEN_DIR, "oauth2_token.json"))
    )


def _client_from_tokens():
    """Restore session from disk — zero network calls to Garmin SSO."""
    client = Garmin("", "")
    client.login(tokenstore=TOKEN_DIR)
    return client


@app.get("/api/health")
def health():
    return {"status": "ok"}


class LoginBody(BaseModel):
    email: str
    password: str


@app.post("/api/login")
def login(body: LoginBody):
    """
    Full SSO login. Saves tokens to TOKEN_DIR.
    Response includes the raw token JSON so you can copy them into
    GARMIN_OAUTH1_JSON / GARMIN_OAUTH2_JSON Vercel env vars.
    """
    try:
        client = Garmin(body.email, body.password)
        client.login()
        client.garth.dump(TOKEN_DIR)
        with open(os.path.join(TOKEN_DIR, "oauth1_token.json")) as f:
            oauth1 = f.read()
        with open(os.path.join(TOKEN_DIR, "oauth2_token.json")) as f:
            oauth2 = f.read()
        return {
            "ok": True,
            "username": client.display_name,
            "oauth1_json": oauth1,
            "oauth2_json": oauth2,
        }
    except Exception as exc:
        raise HTTPException(status_code=401, detail=str(exc))


@app.get("/api/auth-status")
def auth_status():
    """Return whether a valid saved session exists (no network call)."""
    if not _tokens_exist():
        return {"authenticated": False, "username": None}
    try:
        client = _client_from_tokens()
        return {"authenticated": True, "username": client.display_name}
    except Exception:
        return {"authenticated": False, "username": None}


@app.get("/api/demo")
def demo():
    import random
    from datetime import datetime, timedelta

    rng = random.Random(42)
    now = datetime.now()
    names = [
        "Carrera matutina", "Rodaje suave", "Tirada larga", "Fartlek",
        "Entrenamiento de tempo", "Carrera de recuperación", "Serie de intervalos",
        "Rodaje continuo", "Carrera nocturna", "Entrenamiento de pista",
    ]

    activities = []
    # Spread 60 runs across the last 18 months, denser toward recent months
    total_days = 18 * 30
    # Place runs roughly every 9 days with some jitter
    day_offsets = sorted(rng.randint(0, total_days) for _ in range(60))

    for i, day_offset in enumerate(day_offsets):
        # Progress 0→1 over the 18 months (older runs have lower progress)
        progress = day_offset / total_days

        date = now - timedelta(days=total_days - day_offset)
        date = date.replace(
            hour=rng.choice([7, 8, 9, 18, 19]),
            minute=rng.randint(0, 59),
            second=0,
            microsecond=0,
        )

        # Pace improves from ~360s/km (6:00) to ~300s/km (5:00) with noise
        base_pace = 360 - progress * 60
        pace_seconds = int(base_pace + rng.gauss(0, 12))
        pace_seconds = max(270, min(420, pace_seconds))  # clamp 4:30–7:00

        # Distance: mix of easy (5-10km), medium (10-15km), long (15-18km)
        run_type = rng.random()
        if run_type < 0.5:
            distance_km = round(rng.uniform(5, 10), 2)
        elif run_type < 0.85:
            distance_km = round(rng.uniform(10, 15), 2)
        else:
            distance_km = round(rng.uniform(15, 18), 2)

        duration_min = round(distance_km * pace_seconds / 60, 1)

        # HR: slightly correlated with pace (faster → higher HR as fitness improves)
        base_hr = 165 - progress * 10
        avg_hr = int(base_hr + rng.gauss(0, 5))
        avg_hr = max(145, min(175, avg_hr))

        calories = int(distance_km * rng.uniform(62, 72))

        activities.append({
            "id": 1000 + i,
            "name": rng.choice(names),
            "date": date.strftime("%Y-%m-%d %H:%M:%S"),
            "distance_km": distance_km,
            "duration_min": duration_min,
            "pace_seconds": pace_seconds,
            "avg_hr": avg_hr,
            "calories": calories,
        })

    # Most recent first (same order as real Garmin endpoint)
    activities.reverse()

    total_runs = len(activities)
    total_km = round(sum(a["distance_km"] for a in activities), 2)
    paces = [a["pace_seconds"] for a in activities]
    avg_pace_seconds = round(sum(paces) / len(paces))
    best_pace_seconds = min(paces)
    avg_hr = round(sum(a["avg_hr"] for a in activities) / total_runs)

    return {
        "total_runs": total_runs,
        "total_km": total_km,
        "avg_pace_seconds": avg_pace_seconds,
        "best_pace_seconds": best_pace_seconds,
        "avg_hr": avg_hr,
        "activities": activities,
        "is_demo": True,
    }


@app.get("/api/running")
def running():
    if not _tokens_exist():
        return JSONResponse(
            status_code=401,
            content={"error": "No autenticado", "detail": "Usa el botón Conectar Garmin para iniciar sesión."},
        )

    try:
        client = _client_from_tokens()
    except Exception as exc:
        return JSONResponse(
            status_code=401,
            content={"error": "Sesión inválida", "detail": str(exc)},
        )

    try:
        raw = client.get_activities(0, 50)
    except Exception as exc:
        # Tokens rejected by Garmin — wipe so the user can re-login
        shutil.rmtree(TOKEN_DIR, ignore_errors=True)
        return JSONResponse(
            status_code=502,
            content={"error": "Error al obtener actividades", "detail": str(exc)},
        )

    activities = []
    for a in raw:
        type_key = a.get("activityType", {}).get("typeKey", "")
        if "run" not in type_key.lower():
            continue

        avg_speed = a.get("averageSpeed", 0)
        pace_seconds = round(1000 / avg_speed) if avg_speed and avg_speed > 0 else 0

        distance_m = a.get("distance", 0) or 0
        distance_km = round(distance_m / 1000, 2)

        duration_sec = a.get("duration", 0) or 0
        duration_min = round(duration_sec / 60, 1)

        activities.append({
            "id": a.get("activityId"),
            "name": a.get("activityName", ""),
            "date": a.get("startTimeLocal", ""),
            "distance_km": distance_km,
            "duration_min": duration_min,
            "pace_seconds": pace_seconds,
            "avg_hr": a.get("averageHR"),
            "calories": a.get("calories"),
        })

    total_runs = len(activities)
    total_km = round(sum(a["distance_km"] for a in activities), 2)

    paces = [a["pace_seconds"] for a in activities if a["pace_seconds"] > 0]
    avg_pace_seconds = round(sum(paces) / len(paces)) if paces else 0
    best_pace_seconds = min(paces) if paces else 0

    hrs = [a["avg_hr"] for a in activities if a["avg_hr"]]
    avg_hr = round(sum(hrs) / len(hrs)) if hrs else 0

    return {
        "total_runs": total_runs,
        "total_km": total_km,
        "avg_pace_seconds": avg_pace_seconds,
        "best_pace_seconds": best_pace_seconds,
        "avg_hr": avg_hr,
        "activities": activities,
    }
