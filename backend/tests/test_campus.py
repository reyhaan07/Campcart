"""Campus home: admin-posted notices and upcoming events."""
from datetime import date, timedelta

from tests.conftest import sql


def test_only_admins_post_and_delete_notices(admin, make_user, client):
    u = make_user()
    assert u.post("/api/v1/admin/campus/notices", json={"title": "Exam hall change"}).status_code == 403
    assert client.get("/api/v1/campus/home").status_code == 401
    assert admin.post("/api/v1/admin/campus/notices", json={"title": "x"}).status_code == 422
    r = admin.post("/api/v1/admin/campus/notices", json={"title": "  Exam hall change ", "body": "Block C, room 204."})
    assert r.status_code == 201, r.text
    n = r.json()
    assert n["title"] == "Exam hall change" and n["posted_by"] == "Admin Person"
    assert any(x["id"] == n["id"] for x in u.get("/api/v1/campus/home").json()["notices"])
    assert any(x["id"] == n["id"] for x in u.get("/api/v1/campus/notices").json()["items"])
    assert u.delete(f"/api/v1/admin/campus/notices/{n['id']}").status_code == 403
    assert admin.delete(f"/api/v1/admin/campus/notices/{n['id']}").status_code == 204
    assert admin.delete(f"/api/v1/admin/campus/notices/{n['id']}").status_code == 404
    assert sql("select count(*) from admin_activity_logs where action in ('notice_posted', 'notice_deleted') and entity_id = %s", n["id"])[0][0] == 2


def test_home_lists_only_upcoming_events_soonest_first(admin, make_user):
    today = date.today()
    ids = {}
    for title, days in (("Past fest", -3), ("College Fest", 9), ("Internal Exam", 2)):
        r = admin.post("/api/v1/admin/campus/events", json={"title": title, "starts_on": str(today + timedelta(days=days)), "location": "Main hall"})
        assert r.status_code == 201, r.text
        ids[title] = r.json()["id"]
    titles = [e["title"] for e in make_user().get("/api/v1/campus/home").json()["events"] if e["id"] in ids.values()]
    assert titles == ["Internal Exam", "College Fest"]
    listed = admin.get("/api/v1/admin/campus").json()
    assert {"Past fest", "College Fest", "Internal Exam"} <= {e["title"] for e in listed["events"]}
    assert admin.post("/api/v1/admin/campus/events", json={"title": "No date"}).status_code == 422
    for i in ids.values():
        assert admin.delete(f"/api/v1/admin/campus/events/{i}").status_code == 204
