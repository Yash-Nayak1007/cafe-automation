import os
from pathlib import Path

from app import create_app

app = create_app()

if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    debug = bool(app.config.get("DEBUG", False))
    env_file = Path(__file__).resolve().parent / ".env"
    extra_files = [str(env_file)] if debug and env_file.is_file() else None
    app.run(host="0.0.0.0", port=port, debug=debug, extra_files=extra_files)
