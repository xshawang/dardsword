# -*- coding: utf-8 -*-
"""
GPU 批量 PBKDF2 派生（可选加速模块）
=====================================
用 CuPy RawKernel 在 NVIDIA GPU 上批量计算 PBKDF2-HMAC-SHA256 / SHA512。
只做密钥派生，AES 验证仍在 CPU（main.py 中）完成。

安装（Windows，任选其一）：
    pip install cupy-cuda12x        # CUDA 12.x（多数新卡）
    pip install cupy-cuda11x        # CUDA 11.x

未安装 CuPy 或无 NVIDIA GPU 时，available() 返回 False，
main.py 自动回退 CPU 多进程穷举。
"""
import sys

_HAVE_CUPY = False
try:
    import numpy as np  # noqa: F401
    import cupy as cp  # noqa: F401

    _HAVE_CUPY = True
except Exception:  # noqa: BLE001
    cp = None

_BATCH = 1 << 16  # 每批候选数（GPU 内存占用极小，可按需调整）

_SRC = r"""
#define ROTR32(x,n) (((x)>>(n))|((x)<<(32-(n))))
#define ROTR64(x,n) (((x)>>(n))|((x)<<(64-(n))))

__constant__ unsigned int K32[64] = {
    0x428a2f98u,0x71374491u,0xb5c0fbcfu,0xe9b5dba5u,0x3956c25bu,0x59f111f1u,0x923f82a4u,0xab1c5ed5u,
    0xd807aa98u,0x12835b01u,0x243185beu,0x550c7dc3u,0x72be5d74u,0x80deb1feu,0x9bdc06a7u,0xc19bf174u,
    0xe49b69c1u,0xefbe4786u,0x0fc19dc6u,0x240ca1ccu,0x2de92c6fu,0x4a7484aau,0x5cb0a9dcu,0x76f988dau,
    0x983e5152u,0xa831c66du,0xb00327c8u,0xbf597fc7u,0xc6e00bf3u,0xd5a79147u,0x06ca6351u,0x14292967u,
    0x27b70a85u,0x2e1b2138u,0x4d2c6dfcu,0x53380d13u,0x650a7354u,0x766a0abbu,0x81c2c92eu,0x92722c85u,
    0xa2bfe8a1u,0xa81a664bu,0xc24b8b70u,0xc76c51a3u,0xd192e819u,0xd6990624u,0xf40e3585u,0x106aa070u,
    0x19a4c116u,0x1e376c08u,0x2748774cu,0x34b0bcb5u,0x391c0cb3u,0x4ed8aa4au,0x5b9cca4fu,0x682e6ff3u,
    0x748f82eeu,0x78a5636fu,0x84c87814u,0x8cc70208u,0x90befffau,0xa4506cebu,0xbef9a3f7u,0xc67178f2u
};
__constant__ unsigned int H32[8] = {
    0x6a09e667u,0xbb67ae85u,0x3c6ef372u,0xa54ff53au,0x510e527fu,0x9b05688cu,0x1f83d9abu,0x5be0cd19u
};

__constant__ unsigned long long K64[80] = {
    0x428a2f98d728ae22ull,0x7137449123ef65cdull,0xb5c0fbcfec4d3b2full,0xe9b5dba58189dbbcull,
    0x3956c25bf348b538ull,0x59f111f1b605d019ull,0x923f82a4af194f9bull,0xab1c5ed5da6d8118ull,
    0xd807aa98a3030242ull,0x12835b0145706fbeull,0x243185be4ee4b28cull,0x550c7dc3d5ffb4e2ull,
    0x72be5d74f27b896full,0x80deb1fe3b1696b1ull,0x9bdc06a725c71235ull,0xc19bf174cf692694ull,
    0xe49b69c19ef14ad2ull,0xefbe4786384f25e3ull,0x0fc19dc68b8cd5b5ull,0x240ca1cc77ac9c65ull,
    0x2de92c6f592b0275ull,0x4a7484aa6ea6e483ull,0x5cb0a9dcbd41fbd4ull,0x76f988da831153b5ull,
    0x983e5152ee66dfabull,0xa831c66d2db43210ull,0xb00327c898fb213full,0xbf597fc7beef0ee4ull,
    0xc6e00bf33da88fc2ull,0xd5a79147930aa725ull,0x06ca6351e003826full,0x142929670a0e6e70ull,
    0x27b70a8546d22ffcull,0x2e1b21385c26c926ull,0x4d2c6dfc5ac42aedull,0x53380d139d95b3dfull,
    0x650a73548baf63deull,0x766a0abb3c77b2a8ull,0x81c2c92e47edaee6ull,0x92722c851482353bull,
    0xa2bfe8a14cf10364ull,0xa81a664bbc423001ull,0xc24b8b70d0f89791ull,0xc76c51a30654be30ull,
    0xd192e819d6ef5218ull,0xd69906245565a910ull,0xf40e35855771202aull,0x106aa07032bbd1b8ull,
    0x19a4c116b8d2d0c8ull,0x1e376c085141ab53ull,0x2748774cdf8eeb99ull,0x34b0bcb5e19b48a8ull,
    0x391c0cb3c5c95a63ull,0x4ed8aa4ae3418acbull,0x5b9cca4f7763e373ull,0x682e6ff3d6b2b8a3ull,
    0x748f82ee5defb2fcull,0x78a5636f43172f60ull,0x84c87814a1f0ab72ull,0x8cc702081a6439ecull,
    0x90befffa23631e28ull,0xa4506cebde82bde9ull,0xbef9a3f7b2c67915ull,0xc67178f2e372532bull,
    0xca273eceea26619cull,0xd186b8c721c0c207ull,0xeada7dd6cde0eb1eull,0xf57d4f7fee6ed178ull,
    0x06f067aa72176fbaull,0x0a637dc5a2c898a6ull,0x113f9804bef90daeull,0x1b710b35131c471bull,
    0x28db77f523047d84ull,0x32caab7b40c72493ull,0x3c9ebe0a15c9bebcull,0x431d67c49c100d4cull,
    0x4cc5d4becb3e42b6ull,0x597f299cfc657e2aull,0x5fcb6fab3ad6faecull,0x6c44198c4a475817ull
};
__constant__ unsigned long long H64[8] = {
    0x6a09e667f3bcc908ull,0xbb67ae8584caa73bull,0x3c6ef372fe94f82bull,0xa54ff53a5f1d36f1ull,
    0x510e527fade682d1ull,0x9b05688c2b3e6c1full,0x1f83d9abfb41bd6bull,0x5be0cd19137e2179ull
};

__device__ void sha256_compress(unsigned int h[8], const unsigned int m[16]) {
    unsigned int w[64];
    #pragma unroll
    for (int i=0;i<16;i++) w[i]=m[i];
    #pragma unroll
    for (int i=16;i<64;i++) {
        unsigned int s0 = ROTR32(w[i-15],7)^ROTR32(w[i-15],18)^(w[i-15]>>3);
        unsigned int s1 = ROTR32(w[i-2],17)^ROTR32(w[i-2],19)^(w[i-2]>>10);
        w[i] = w[i-16]+s0+w[i-7]+s1;
    }
    unsigned int a=h[0],b=h[1],c=h[2],d=h[3],e=h[4],f=h[5],g=h[6],hv=h[7];
    #pragma unroll
    for (int i=0;i<64;i++) {
        unsigned int S1 = ROTR32(e,6)^ROTR32(e,11)^ROTR32(e,25);
        unsigned int ch = (e&f)^((~e)&g);
        unsigned int t1 = hv+S1+ch+K32[i]+w[i];
        unsigned int S0 = ROTR32(a,2)^ROTR32(a,13)^ROTR32(a,22);
        unsigned int maj = (a&b)^(a&c)^(b&c);
        unsigned int t2 = S0+maj;
        hv=g; g=f; f=e; e=d+t1; d=c; c=b; b=a; a=t1+t2;
    }
    h[0]+=a; h[1]+=b; h[2]+=c; h[3]+=d; h[4]+=e; h[5]+=f; h[6]+=g; h[7]+=hv;
}

__device__ void sha256_msg(const unsigned char* data, unsigned int len, unsigned char* out) {
    unsigned int h[8];
    #pragma unroll
    for (int i=0;i<8;i++) h[i]=H32[i];
    unsigned char buf[256];
    for (unsigned int i=0;i<len;i++) buf[i]=data[i];
    buf[len]=0x80u;
    for (unsigned int i=len+1;i<256;i++) buf[i]=0;
    unsigned long long bitlen = (unsigned long long)len*8;
    unsigned int nblocks = (len + 9) / 64 + 1;
    unsigned int last = nblocks*64;
    for (int i=0;i<8;i++) buf[last-8+i] = (unsigned char)(bitlen >> (56-8*i));
    for (unsigned int b=0;b<nblocks;b++) {
        unsigned int m[16];
        #pragma unroll
        for (int i=0;i<16;i++) {
            m[i] = ((unsigned int)buf[b*64+i*4]<<24)|((unsigned int)buf[b*64+i*4+1]<<16)
                 | ((unsigned int)buf[b*64+i*4+2]<<8)|((unsigned int)buf[b*64+i*4+3]);
        }
        sha256_compress(h, m);
    }
    #pragma unroll
    for (int i=0;i<8;i++) {
        out[i*4]   = (unsigned char)(h[i]>>24);
        out[i*4+1] = (unsigned char)(h[i]>>16);
        out[i*4+2] = (unsigned char)(h[i]>>8);
        out[i*4+3] = (unsigned char)(h[i]);
    }
}

__device__ void hmac_sha256(const unsigned char* key, int keylen,
                            const unsigned char* msg, unsigned int msglen,
                            unsigned char* out) {
    unsigned char ipad[64], opad[64];
    for (int i=0;i<64;i++) {
        unsigned char k = (i<keylen)? key[i] : 0;
        ipad[i] = k ^ 0x36u;
        opad[i] = k ^ 0x5cu;
    }
    unsigned char inner[256];
    for (int i=0;i<64;i++) inner[i]=ipad[i];
    for (unsigned int i=0;i<msglen;i++) inner[64+i]=msg[i];
    unsigned char d[32];
    sha256_msg(inner, 64+msglen, d);
    unsigned char outer[128];
    for (int i=0;i<64;i++) outer[i]=opad[i];
    for (int i=0;i<32;i++) outer[64+i]=d[i];
    sha256_msg(outer, 96, out);
}

__device__ void sha512_compress(unsigned long long h[8], const unsigned long long m[16]) {
    unsigned long long w[80];
    #pragma unroll
    for (int i=0;i<16;i++) w[i]=m[i];
    #pragma unroll
    for (int i=16;i<80;i++) {
        unsigned long long s0 = ROTR64(w[i-15],1)^ROTR64(w[i-15],8)^(w[i-15]>>7);
        unsigned long long s1 = ROTR64(w[i-2],19)^ROTR64(w[i-2],61)^(w[i-2]>>6);
        w[i] = w[i-16]+s0+w[i-7]+s1;
    }
    unsigned long long a=h[0],b=h[1],c=h[2],d=h[3],e=h[4],f=h[5],g=h[6],hv=h[7];
    #pragma unroll
    for (int i=0;i<80;i++) {
        unsigned long long S1 = ROTR64(e,14)^ROTR64(e,18)^ROTR64(e,41);
        unsigned long long ch = (e&f)^((~e)&g);
        unsigned long long t1 = hv+S1+ch+K64[i]+w[i];
        unsigned long long S0 = ROTR64(a,28)^ROTR64(a,34)^ROTR64(a,39);
        unsigned long long maj = (a&b)^(a&c)^(b&c);
        unsigned long long t2 = S0+maj;
        hv=g; g=f; f=e; e=d+t1; d=c; c=b; b=a; a=t1+t2;
    }
    h[0]+=a; h[1]+=b; h[2]+=c; h[3]+=d; h[4]+=e; h[5]+=f; h[6]+=g; h[7]+=hv;
}

__device__ void sha512_msg(const unsigned char* data, unsigned int len, unsigned char* out) {
    unsigned long long h[8];
    #pragma unroll
    for (int i=0;i<8;i++) h[i]=H64[i];
    unsigned char buf[512];
    for (unsigned int i=0;i<len;i++) buf[i]=data[i];
    buf[len]=0x80u;
    for (unsigned int i=len+1;i<512;i++) buf[i]=0;
    unsigned long long bitlen = (unsigned long long)len*8;
    unsigned int nblocks = (len + 17) / 128 + 1;
    unsigned int last = nblocks*128;
    for (int i=0;i<8;i++) buf[last-16+i] = 0;
    for (int i=0;i<8;i++) buf[last-8+i] = (unsigned char)(bitlen >> (56-8*i));
    for (unsigned int b=0;b<nblocks;b++) {
        unsigned long long m[16];
        #pragma unroll
        for (int i=0;i<16;i++) {
            unsigned long long v = 0;
            for (int j=0;j<8;j++) v = (v<<8) | (unsigned long long)buf[b*128+i*8+j];
            m[i] = v;
        }
        sha512_compress(h, m);
    }
    #pragma unroll
    for (int i=0;i<8;i++) {
        out[i*8]   = (unsigned char)(h[i]>>56);
        out[i*8+1] = (unsigned char)(h[i]>>48);
        out[i*8+2] = (unsigned char)(h[i]>>40);
        out[i*8+3] = (unsigned char)(h[i]>>32);
        out[i*8+4] = (unsigned char)(h[i]>>24);
        out[i*8+5] = (unsigned char)(h[i]>>16);
        out[i*8+6] = (unsigned char)(h[i]>>8);
        out[i*8+7] = (unsigned char)(h[i]);
    }
}

__device__ void hmac_sha512(const unsigned char* key, int keylen,
                            const unsigned char* msg, unsigned int msglen,
                            unsigned char* out) {
    unsigned char ipad[128], opad[128];
    for (int i=0;i<128;i++) {
        unsigned char k = (i<keylen)? key[i] : 0;
        ipad[i] = k ^ 0x36u;
        opad[i] = k ^ 0x5cu;
    }
    unsigned char inner[512];
    for (int i=0;i<128;i++) inner[i]=ipad[i];
    for (unsigned int i=0;i<msglen;i++) inner[128+i]=msg[i];
    unsigned char d[64];
    sha512_msg(inner, 128+msglen, d);
    unsigned char outer[256];
    for (int i=0;i<128;i++) outer[i]=opad[i];
    for (int i=0;i<64;i++) outer[128+i]=d[i];
    sha512_msg(outer, 192, out);
}

extern "C" __global__ void pbkdf2_sha256_kernel(
    const unsigned char* __restrict__ pins, const int pin_len,
    const unsigned char* __restrict__ salt, const int salt_len,
    const unsigned int iterations, unsigned char* __restrict__ out) {
    long long tid = (long long)blockIdx.x * blockDim.x + threadIdx.x;
    const unsigned char* pin = pins + tid * pin_len;
    unsigned char msg[192];
    for (int i=0;i<salt_len;i++) msg[i]=salt[i];
    msg[salt_len]=0; msg[salt_len+1]=0; msg[salt_len+2]=0; msg[salt_len+3]=1;
    unsigned char t[32], u[32];
    hmac_sha256(pin, pin_len, msg, (unsigned int)salt_len+4, u);
    #pragma unroll
    for (int i=0;i<32;i++) t[i]=u[i];
    for (unsigned int it=1; it<iterations; it++) {
        hmac_sha256(pin, pin_len, u, 32, u);
        #pragma unroll
        for (int i=0;i<32;i++) t[i]^=u[i];
    }
    #pragma unroll
    for (int i=0;i<32;i++) out[tid*32+i]=t[i];
}

extern "C" __global__ void pbkdf2_sha512_kernel(
    const unsigned char* __restrict__ pins, const int pin_len,
    const unsigned char* __restrict__ salt, const int salt_len,
    const unsigned int iterations, unsigned char* __restrict__ out) {
    long long tid = (long long)blockIdx.x * blockDim.x + threadIdx.x;
    const unsigned char* pin = pins + tid * pin_len;
    unsigned char msg[192];
    for (int i=0;i<salt_len;i++) msg[i]=salt[i];
    msg[salt_len]=0; msg[salt_len+1]=0; msg[salt_len+2]=0; msg[salt_len+3]=1;
    unsigned char t[64], u[64];
    hmac_sha512(pin, pin_len, msg, (unsigned int)salt_len+4, u);
    #pragma unroll
    for (int i=0;i<64;i++) t[i]=u[i];
    for (unsigned int it=1; it<iterations; it++) {
        hmac_sha512(pin, pin_len, u, 64, u);
        #pragma unroll
        for (int i=0;i<64;i++) t[i]^=u[i];
    }
    #pragma unroll
    for (int i=0;i<32;i++) out[tid*32+i]=t[i];
}
"""

_MOD = None
_KERNELS = {}


def available():
    """是否可用：CuPy 已安装且存在 NVIDIA GPU。"""
    if not _HAVE_CUPY:
        return False
    try:
        return int(cp.cuda.runtime.getDeviceCount()) > 0
    except Exception:  # noqa: BLE001
        return False


def batch_size():
    return _BATCH


def _get_kernel(algo):
    global _MOD, _KERNELS
    if _MOD is None:
        _MOD = cp.RawModule(code=_SRC)
        _KERNELS = {
            "sha256": _MOD.get_function("pbkdf2_sha256_kernel"),
            "sha512": _MOD.get_function("pbkdf2_sha512_kernel"),
        }
    return _KERNELS[algo]


def _self_test(kernel_name):
    """用 hashlib 验证 GPU 派生结果与 CPU 一致。"""
    import hashlib

    kernel = _get_kernel(kernel_name)
    n, width = 4, 4
    pins = ["0000", "0001", "0042", "1234"]
    salt = b"test-salt-16byte"
    iters = 1000
    pin_bytes = "".join(pins).encode("ascii")
    pins_g = cp.asarray(np.frombuffer(pin_bytes, dtype=np.uint8))
    salt_g = cp.asarray(np.frombuffer(salt, dtype=np.uint8))
    out_g = cp.zeros((n, 32), dtype=np.uint8)
    grid = ((n + 255) // 256,)
    kernel(grid, (256,), (pins_g, np.int32(width), salt_g, np.int32(len(salt)),
                           np.uint32(iters), out_g))
    cp.cuda.Stream.null.synchronize()
    gpu_out = cp.asnumpy(out_g)
    algo_hash = "sha256" if kernel_name == "sha256" else "sha512"
    for i, pin in enumerate(pins):
        cpu_key = hashlib.pbkdf2_hmac(algo_hash, pin.encode(), salt, iters, 32)
        if bytes(gpu_out[i]) != cpu_key:
            print(f"[gpu_pbkdf2] self-test FAILED for {pin} ({algo_hash})", file=sys.stderr)
            return False
    return True


def derive(algo, pins, salt, iterations):
    """批量派生。

    algo: "sha256" | "sha512"
    pins: 等宽数字字符串列表（如 ["0000", ...]）
    salt: bytes（原样作为 PBKDF2 salt；tonhub/ronin 需先 encode 成 UTF-8）
    iterations: PBKDF2 迭代次数
    返回: numpy uint8 数组 (N, 32)，每行一个派生密钥。
    """
    if not _HAVE_CUPY:
        raise RuntimeError("CuPy 不可用")
    if not pins:
        return np.empty((0, 32), dtype=np.uint8)
    if not isinstance(salt, bytes):
        salt = salt.encode("utf-8")
    n = len(pins)
    width = len(pins[0])
    kernel = _get_kernel(algo)
    pin_bytes = "".join(pins).encode("ascii")
    pins_g = cp.asarray(np.frombuffer(pin_bytes, dtype=np.uint8))
    salt_g = cp.asarray(np.frombuffer(salt, dtype=np.uint8))
    out_g = cp.zeros((n, 32), dtype=np.uint8)
    grid = ((n + 255) // 256,)
    kernel(grid, (256,), (pins_g, np.int32(width), salt_g, np.int32(len(salt)),
                           np.uint32(iterations), out_g))
    cp.cuda.Stream.null.synchronize()
    return cp.asnumpy(out_g)


def run_self_test():
    """加载时/首次调用前的自检，保证 GPU 结果与 hashlib 一致。"""
    if not available():
        return False
    try:
        return _self_test("sha256") and _self_test("sha512")
    except Exception as e:  # noqa: BLE001
        print(f"[gpu_pbkdf2] self-test error: {e}", file=sys.stderr)
        return False


if __name__ == "__main__":
    if available():
        ok = run_self_test()
        print("GPU PBKDF2 self-test:", "OK" if ok else "FAILED")
    else:
        print("CuPy/NVIDIA GPU 不可用。安装: pip install cupy-cuda12x")
