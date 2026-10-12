"""
seed_db.py — CLI Database Seeder for LearnioX.

Delegates directly to app.services.seed_service.SeedService.
Safe to re-run multiple times without duplicate keys.
"""

import asyncio
from app.services.seed_service import SeedService


if __name__ == "__main__":
    asyncio.run(SeedService.run_manual_seed())
