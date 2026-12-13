"""Run against an isolated server with PostgreSQL, Redis and mock payments."""

import secrets
import subprocess
import uuid

import httpx


def call(client, path, data=None, method="POST"):
    headers = {"X-CSRF-Token": client.cookies.get("csrf_token", "")}
    response = client.request(
        "GET" if data is None else method, path, json=data, headers=headers
    )
    print(path, response.status_code)
    if not response.is_success:
        raise RuntimeError((path, response.status_code, response.json().get("message")))
    body = response.json()
    assert body["success"]
    return body["data"]


def account(client):
    credentials = {
        "email": f"journey-{uuid.uuid4().hex}@example.com",
        "password": secrets.token_hex(16),
    }
    profile = call(client, "auth/signup", dict(credentials, name="Journey Test"))[
        "user"
    ]
    assert call(client, "auth/me")["id"] == profile["id"]
    call(client, "auth/logout", {})
    assert not client.cookies.get("access_token")
    assert client.get("auth/me").status_code == 401
    call(client, "auth/login", credentials)
    call(client, "auth/refresh", {})
    assert call(client, "auth/me")["id"] == profile["id"]
    return profile["id"]


def main():
    # This creates data and requests a mock refund. Never target a shared service.
    import os

    if os.getenv("ENVIRONMENT") != "test" or os.getenv("PAYMENT_PROVIDER") != "mock":
        raise RuntimeError("Use only an isolated test environment with mock payments")
    url = "http://127.0.0.1:58000/api/v1/"
    with httpx.Client(base_url=url, timeout=20) as teacher:
        owner = account(teacher)
        school = call(
            teacher, "institutions", {"name": "Test Academy " + uuid.uuid4().hex[:10]}
        )
        assert school["owner_id"] == owner
        teacher.headers["X-Institution-ID"] = school["id"]
        billing = f"institutions/{school['id']}/subscription"
        plan = call(
            teacher, billing + "/checkout", {"plan_code": "PRO", "provider": "MOCK"}
        )
        assert plan["status"] == "ACTIVE"
        course = call(
            teacher,
            "courses",
            {
                "institution_id": school["id"],
                "access_type": "PAID",
                "price": 100,
                "title": "Course " + uuid.uuid4().hex,
                "description": "An introductory course for integration testing with real database records.",
            },
        )
        module = call(
            teacher, f"courses/{course['id']}/modules", {"title": "First module"}
        )
        lesson = call(
            teacher, f"modules/{module['id']}/lessons", {"title": "First lesson"}
        )
        lesson_path = f"lessons/{lesson['id']}"
        media = subprocess.check_output(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                "testsrc2=size=160x90:rate=10",
                "-t",
                "1",
                "-c:v",
                "libx264",
                "-movflags",
                "frag_keyframe+empty_moov",
                "-f",
                "mp4",
                "pipe:1",
            ]
        )
        upload = teacher.post(
            "storage/upload/video",
            files={"video": ("test.mp4", media, "video/mp4")},
            headers={"X-CSRF-Token": teacher.cookies["csrf_token"]},
        )
        upload.raise_for_status()
        file_id = upload.json()["data"]["id"]
        call(
            teacher,
            lesson_path + "/content",
            {"file_id": file_id, "content_type": "VIDEO"},
        )
        quiz = call(
            teacher,
            lesson_path + "/quizzes",
            {"title": "Addition quiz", "passing_marks": 1, "total_marks": 1},
        )
        quiz_path = f"quizzes/{quiz['id']}"
        call(
            teacher,
            quiz_path + "/questions",
            {
                "question": "What is one plus one?",
                "options": [
                    {"option_text": "Two", "is_correct": True},
                    {"option_text": "Three", "is_correct": False},
                ],
            },
        )
        call(teacher, quiz_path + "/publish", {}, "PATCH")
        call(teacher, lesson_path + "/publish", {}, "PATCH")
        call(teacher, f"courses/{course['id']}/publish", {}, "PATCH")

        with httpx.Client(base_url=url, timeout=20) as learner:
            account(learner)
            learner.headers["X-Institution-ID"] = school["id"]
            order = call(learner, f"courses/{course['id']}/checkout", {})
            assert order["provider"] == "MOCK"
            (purchase,) = call(learner, "users/me/purchases")
            assert (
                purchase["course_id"] == course["id"]
                and purchase["status"] == "SUCCESS"
            )
            (enrollment,) = call(learner, "users/me/enrollments")["items"]
            assert (
                enrollment["course_id"] == course["id"]
                and enrollment["status"] == "ACTIVE"
            )
            content = call(learner, lesson_path + "/content")
            assert content["file_id"] == file_id
            assert content["file_url"]
            preview = learner.get(f"storage/files/{file_id}/preview")
            preview.raise_for_status()
            assert preview.content == media
            subprocess.run(
                ["ffmpeg", "-v", "error", "-xerror", "-i", "pipe:0", "-f", "null", "-"],
                input=preview.content,
                check=True,
            )
            (listed,) = call(learner, lesson_path + "/quizzes")
            assert listed["status"] == "PUBLISHED"
            (question,) = call(learner, quiz_path + "/questions")
            for answer, expected in [("Three", False), ("Two", True)]:
                attempt = call(learner, quiz_path + "/start", {})
                option = next(
                    item
                    for item in question["options"]
                    if item["option_text"] == answer
                )
                result = call(
                    learner,
                    quiz_path + "/submit",
                    {
                        "answers": [
                            {"question_id": question["id"], "option_id": option["id"]}
                        ]
                    },
                )
                assert result["attempt_id"] == attempt["attempt_id"]
                assert result["passed"] is expected
                assert result["score"] == int(expected)
            claim = f"certificates/courses/{course['id']}/claim"
            denied = learner.post(
                claim, headers={"X-CSRF-Token": learner.cookies["csrf_token"]}
            )
            assert denied.status_code == 403
            call(learner, lesson_path + "/start", {})
            call(
                learner,
                lesson_path + "/progress",
                {"progress_percentage": 50, "last_position": 1},
                "PATCH",
            )
            assert call(learner, lesson_path + "/progress")["last_position"] == 1
            call(learner, lesson_path + "/complete", {})
            progress = call(learner, f"courses/{course['id']}/progress")
            assert progress["progress_percentage"] == 100
            (completed,) = call(learner, "users/me/enrollments")["items"]
            assert completed["course_title"] == course["title"]
            assert completed["progress_percentage"] == 100
            certificate = call(learner, claim, {})
            assert call(learner, claim, {})["id"] == certificate["id"]
            number = certificate["certificate_number"]
            with httpx.Client(base_url=url) as guest:
                assert call(guest, "certificates/verify/" + number)["valid"]
            (notice,) = [
                item
                for item in call(learner, "notifications")["items"]
                if item["link"] == f"/cert/{number}"
            ]
            assert not notice["is_read"]
            assert call(learner, f"notifications/{notice['id']}/read", {}, "PATCH")[
                "is_read"
            ]
            assert not any(
                item["id"] == notice["id"]
                for item in call(learner, "notifications?unread_only=true")["items"]
            )
            refund = call(teacher, f"purchases/{purchase['purchase_id']}/refund", {})
            assert refund["status"] == "REFUNDED"
            assert call(learner, "users/me/purchases")[0]["status"] == "REFUNDED"
            assert not any(
                item["status"] == "ACTIVE"
                for item in call(learner, "users/me/enrollments")["items"]
            )
            assert learner.get(lesson_path + "/content").status_code in {403, 404}
        assert (
            call(teacher, billing + "/cancel", {"immediate": True})["status"]
            == "CANCELLED"
        )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        import traceback

        frames = traceback.extract_tb(exc.__traceback__)
        line = next(f.lineno for f in reversed(frames) if f.name == "main")
        print(
            f"::error file=tests/journeys.py,line={line}::Journey failed with {type(exc).__name__}"
        )
        raise
