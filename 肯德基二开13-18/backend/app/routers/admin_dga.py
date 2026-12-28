"""DGA 域名管理 Admin API"""
from fastapi import APIRouter, Query, Depends
from app.utils.dga import generate_domains, SEEDS, VERIFIED_DOMAINS
from app.utils.response import success
from app.routers.deps import get_current_user

router = APIRouter(
    prefix="/api/admin/dga",
    tags=["DGA"],
    dependencies=[Depends(get_current_user)],
)


@router.get("/pools")
def list_pools():
    """列出所有 DGA 种子池"""
    pools = []
    for name, seed in SEEDS.items():
        verified = []
        for (pool_name, idx), domain in VERIFIED_DOMAINS.items():
            if pool_name == name:
                verified.append({"index": idx, "domain": domain})
        pools.append({
            "name": name,
            "seed": seed,
            "description": "部署池：拉取下一阶段 payload" if name == "deployment" else "回传池：日常 C2 数据上报",
            "verified_domains": verified,
        })
    return success(pools)


@router.get("/generate")
def generate(
    seed: str = Query(None, description="自定义种子字符串"),
    pool: str = Query(None, description="内置池名: deployment | reporting"),
    count: int = Query(50, ge=1, le=512, description="生成数量"),
):
    """生成 DGA 候选域名列表"""
    if pool and pool in SEEDS:
        seed = SEEDS[pool]
    if not seed:
        return success({"error": "请提供 seed 或 pool 参数"})

    domains = generate_domains(seed, count)
    return success({
        "seed": seed,
        "pool": pool,
        "count": count,
        "domains": domains,
    })


@router.get("/export")
def export_domains(
    pool: str = Query("all", description="deployment | reporting | all"),
    count: int = Query(512, ge=1, le=512),
    format: str = Query("txt", description="txt | json"),
):
    """导出 DGA 域名列表"""
    if format == "json":
        from fastapi.responses import JSONResponse
        result = {}
        pools = SEEDS.items() if pool == "all" else [(pool, SEEDS.get(pool, ""))]
        for name, seed in pools:
            if seed:
                result[name] = {"seed": seed, "domains": generate_domains(seed, count)}
        return JSONResponse(content=result)
    else:
        lines = []
        pools = SEEDS.items() if pool == "all" else [(pool, SEEDS.get(pool, ""))]
        for name, seed in pools:
            if seed:
                lines.append(f"# pool={name} seed={seed}")
                lines.extend(generate_domains(seed, count))
        from fastapi.responses import PlainTextResponse
        return PlainTextResponse("\n".join(lines), media_type="text/plain")
