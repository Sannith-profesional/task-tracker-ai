from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from database import get_db
from models import User
from pydantic import BaseModel
import httpx

router = APIRouter()

class GoogleToken(BaseModel):
    token: str

@router.post("/google")
async def google_auth(payload: GoogleToken, db: Session = Depends(get_db)):
    # Verify token with Google
    async with httpx.AsyncClient() as client:
        response = await client.get(
            f"https://oauth2.googleapis.com/tokeninfo?id_token={payload.token}"
        )
    
    data = response.json()
    
    email = data.get("email")
    name = data.get("name")
    avatar = data.get("picture")

    # Find or create user
    user = db.query(User).filter(User.email == email).first()
    if not user:
        user = User(email=email, name=name, avatar=avatar)
        db.add(user)
        db.commit()
        db.refresh(user)

    return {
        "message": "Login successful",
        "user": {
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "avatar": user.avatar
        }
    }