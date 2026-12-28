from fastapi.responses import JSONResponse
from app.schemas import ResponseModel


def success(data=None, msg="success", code=0):
    return JSONResponse(content=ResponseModel(code=code, msg=msg, data=data).model_dump())


def error(msg="error", code=1, data=None):
    return JSONResponse(content=ResponseModel(code=code, msg=msg, data=data).model_dump())
