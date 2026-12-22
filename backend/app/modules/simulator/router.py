"""The writer simulator. Every route is the signed-in person's own game; no id of a game is accepted."""

from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.dependencies import SessionDep, UserDep
from app.api.schemas import Page
from app.modules.simulator import service
from app.modules.simulator.schemas import MoveIn, SimCharacterIn, SimDossierIn, SimulatorOut, SimWorkOut

router = APIRouter(tags=["simulator"])


@router.get("/me/simulator")
async def simulator_state(user: UserDep, session: SessionDep) -> SimulatorOut:
    return SimulatorOut.of(*await service.state(session, user))


@router.post("/manage/simulator", status_code=status.HTTP_201_CREATED)
async def create_character(body: SimCharacterIn, user: UserDep, session: SessionDep) -> SimulatorOut:
    return SimulatorOut.of(*await service.create(session, user, body))


@router.put("/manage/simulator/dossier")
async def update_dossier(body: SimDossierIn, user: UserDep, session: SessionDep) -> SimulatorOut:
    return SimulatorOut.of(*await service.update_dossier(session, user, body))


@router.delete("/manage/simulator", status_code=status.HTTP_204_NO_CONTENT)
async def restart(user: UserDep, session: SessionDep) -> Response:
    await service.restart(session, user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/manage/simulator/moves")
async def make_move(body: MoveIn, user: UserDep, session: SessionDep) -> SimulatorOut:
    return SimulatorOut.of(*await service.move(session, user, body))


@router.get("/me/simulator/works")
async def works(
    user: UserDep,
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[SimWorkOut]:
    rows, total = await service.works(session, user, limit, offset)
    return Page(items=[SimWorkOut.of(row) for row in rows], total=total)
