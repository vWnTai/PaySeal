from __future__ import annotations

import uuid

from fastapi import HTTPException


class InvalidMfaCode(HTTPException):
    """Sai mã MFA. Được ghi vào nhật ký kiểm toán (MFA_FAILED) bởi handler trong app.main."""

    def __init__(self, user_id: uuid.UUID) -> None:
        super().__init__(status_code=401, detail="Invalid MFA code")
        self.user_id = user_id
