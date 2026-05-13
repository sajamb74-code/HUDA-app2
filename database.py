from fastapi import APIRouter
from api.v1 import auth, users, pois, groups, emergency, home, colab_routing

router = APIRouter(prefix="/api/v1")

router.include_router(auth.router)
router.include_router(users.router)
router.include_router(pois.router)
router.include_router(groups.router)
router.include_router(emergency.router)
router.include_router(home.router)
router.include_router(colab_routing.router)
