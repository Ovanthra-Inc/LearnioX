import time
from unittest.mock import patch

from app.modules.setup_agent.orchestrator import InterServiceCircuitBreaker


def test_circuit_breaker_trips_and_recovers_after_timeout():
    cb = InterServiceCircuitBreaker(failure_threshold=2, recovery_timeout=10.0)
    assert cb.is_tripped("server-service") is False

    cb.record_failure("server-service")
    assert cb.is_tripped("server-service") is False

    with patch.object(time, "monotonic", return_value=100.0):
        cb.record_failure("server-service")
        assert cb.is_tripped("server-service") is True

    # Before recovery_timeout expires
    with patch.object(time, "monotonic", return_value=105.0):
        assert cb.is_tripped("server-service") is True

    # After recovery_timeout expires -> HALF_OPEN allows probe
    with patch.object(time, "monotonic", return_value=111.0):
        assert cb.is_tripped("server-service") is False

    cb.record_success("server-service")
    assert cb.is_tripped("server-service") is False
