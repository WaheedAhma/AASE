"""Locust load profiles: 30 / 50 / 100 / 250 concurrent users hitting health + projects.

Run (not on every PR):
  locust -f backend/load/locustfile.py --headless -u 30 -r 5 -t 1m --host http://127.0.0.1:8000
"""

from locust import HttpUser, between, task


class WorkspaceUser(HttpUser):
    wait_time = between(0.2, 1.0)

    @task(5)
    def health(self) -> None:
        self.client.get("/health")

    @task(1)
    def list_projects(self) -> None:
        self.client.get("/v1/projects")
