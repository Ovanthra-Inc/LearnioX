import sys
from pathlib import Path

# Ensure apps/api-gateway is on sys.path
gateway_root = Path(__file__).resolve().parent.parent
if str(gateway_root) not in sys.path:
    sys.path.insert(0, str(gateway_root))
