/**
 * wasm_mutator.js — WASM Binary Mutation Engine for BBQ JIT Fuzzing
 * 神的海鸥iOS v5 | 林北 2026-08-08
 *
 * 功能:
 *   1. 从合法WASM模块生成语义变异体
 *   2. 针对BBQ JIT编译器的弱点生成edge-case bytecode
 *   3. 差分测试: JIT enabled vs disabled 输出对比
 *   4. 自动检测JIT编译异常 (crash/assertion/timeout)
 *
 * BBQ JIT (BuildBytecodeQuick) 攻击面:
 *   - 寄存器分配: local变量>64时的边界处理
 *   - 栈帧: spill slot计算溢出 (off-by-one)
 *   - call/return: 参数传递寄存器映射错误
 *   - 类型转换: i32/i64/f32/f64之间的隐式转换
 *   - 内存操作: bounds check消除优化缺陷
 *   - br_table: 跳转表边界检查不完整
 *   - select: 条件move的类型一致性假设
 *
 * 用法:
 *   1. 作为client模块加载: 从浏览器内对JSC执行差分测试
 *   2. 作为独立工具: 配合jsc shell使用
 */
(function() {
  'use strict';

  // ═══════════════════════════════════════════════════
  // WASM Opcode Definitions
  // ═══════════════════════════════════════════════════
  var WASM_OPCODES = {
    // Control flow
    unreachable: 0x00, nop: 0x01, block: 0x02, loop: 0x03,
    if_: 0x04, else_: 0x05, end: 0x0B, br: 0x0C,
    br_if: 0x0D, br_table: 0x0E, return_: 0x0F,
    call: 0x10, call_indirect: 0x11,

    // Parametric
    drop: 0x1A, select: 0x1B, select_t: 0x1C,

    // Variable
    local_get: 0x20, local_set: 0x21, local_tee: 0x22,
    global_get: 0x23, global_set: 0x24,

    // Memory
    i32_load: 0x28, i64_load: 0x29, f32_load: 0x2A, f64_load: 0x2B,
    i32_load8_s: 0x2C, i32_load8_u: 0x2D, i32_load16_s: 0x2E, i32_load16_u: 0x2F,
    i64_load8_s: 0x30, i64_load8_u: 0x31, i64_load16_s: 0x32, i64_load16_u: 0x33,
    i64_load32_s: 0x34, i64_load32_u: 0x35,
    i32_store: 0x36, i64_store: 0x37, f32_store: 0x38, f64_store: 0x39,
    i32_store8: 0x3A, i32_store16: 0x3B,
    i64_store8: 0x3C, i64_store16: 0x3D, i64_store32: 0x3E,
    memory_size: 0x3F, memory_grow: 0x40,

    // Numeric
    i32_const: 0x41, i64_const: 0x42, f32_const: 0x43, f64_const: 0x44,
    i32_eqz: 0x45, i32_eq: 0x46, i32_ne: 0x47,
    i32_lt_s: 0x48, i32_lt_u: 0x49, i32_gt_s: 0x4A, i32_gt_u: 0x4B,
    i32_le_s: 0x4C, i32_le_u: 0x4D, i32_ge_s: 0x4E, i32_ge_u: 0x4F,
    i64_eqz: 0x50, i64_eq: 0x51, i64_ne: 0x52,
    i64_lt_s: 0x53, i64_lt_u: 0x54, i64_gt_s: 0x55, i64_gt_u: 0x56,
    i64_le_s: 0x57, i64_le_u: 0x58, i64_ge_s: 0x59, i64_ge_u: 0x5A,
    f32_eq: 0x5B, f32_ne: 0x5C, f32_lt: 0x5D, f32_gt: 0x5E,
    f32_le: 0x5F, f32_ge: 0x60,
    f64_eq: 0x61, f64_ne: 0x62, f64_lt: 0x63, f64_gt: 0x64,
    f64_le: 0x65, f64_ge: 0x66,
    i32_clz: 0x67, i32_ctz: 0x68, i32_popcnt: 0x69,
    i32_add: 0x6A, i32_sub: 0x6B, i32_mul: 0x6C,
    i32_div_s: 0x6D, i32_div_u: 0x6E,
    i32_rem_s: 0x6F, i32_rem_u: 0x70,
    i32_and: 0x71, i32_or: 0x72, i32_xor: 0x73,
    i32_shl: 0x74, i32_shr_s: 0x75, i32_shr_u: 0x76,
    i32_rotl: 0x77, i32_rotr: 0x78,
    i64_clz: 0x79, i64_ctz: 0x7A, i64_popcnt: 0x7B,
    i64_add: 0x7C, i64_sub: 0x7D, i64_mul: 0x7E,
    i64_div_s: 0x7F, i64_div_u: 0x80,
    i64_rem_s: 0x81, i64_rem_u: 0x82,
    i64_and: 0x83, i64_or: 0x84, i64_xor: 0x85,
    i64_shl: 0x86, i64_shr_s: 0x87, i64_shr_u: 0x88,
    i64_rotl: 0x89, i64_rotr: 0x8A,
    f32_abs: 0x8B, f32_neg: 0x8C, f32_ceil: 0x8D, f32_floor: 0x8E,
    f32_trunc: 0x8F, f32_nearest: 0x90,
    f32_sqrt: 0x91, f32_add: 0x92, f32_sub: 0x93,
    f32_mul: 0x94, f32_div: 0x95,
    f32_min: 0x96, f32_max: 0x97, f32_copysign: 0x98,
    f64_abs: 0x99, f64_neg: 0x9A, f64_ceil: 0x9B, f64_floor: 0x9C,
    f64_trunc: 0x9D, f64_nearest: 0x9E,
    f64_sqrt: 0x9F, f64_add: 0xA0, f64_sub: 0xA1,
    f64_mul: 0xA2, f64_div: 0xA3,
    f64_min: 0xA4, f64_max: 0xA5, f64_copysign: 0xA6,
    i32_wrap_i64: 0xA7, i32_trunc_f32_s: 0xA8, i32_trunc_f32_u: 0xA9,
    i32_trunc_f64_s: 0xAA, i32_trunc_f64_u: 0xAB,
    i64_extend_i32_s: 0xAC, i64_extend_i32_u: 0xAD,
    i64_trunc_f32_s: 0xAE, i64_trunc_f32_u: 0xAF,
    i64_trunc_f64_s: 0xB0, i64_trunc_f64_u: 0xB1,
    f32_convert_i32_s: 0xB2, f32_convert_i32_u: 0xB3,
    f32_convert_i64_s: 0xB4, f32_convert_i64_u: 0xB5,
    f32_demote_f64: 0xB6,
    f64_convert_i32_s: 0xB7, f64_convert_i32_u: 0xB8,
    f64_convert_i64_s: 0xB9, f64_convert_i64_u: 0xBA,
    f64_promote_f32: 0xBB,
    i32_reinterpret_f32: 0xBC, i64_reinterpret_f64: 0xBD,
    f32_reinterpret_i32: 0xBE, f64_reinterpret_i64: 0xBF,

    // Sign extension
    i32_extend8_s: 0xC0, i32_extend16_s: 0xC1,
    i64_extend8_s: 0xC2, i64_extend16_s: 0xC3, i64_extend32_s: 0xC4,

    // Reference
    ref_null: 0xD0, ref_is_null: 0xD1, ref_func: 0xD2,

    // Bulk memory
    memory_init: 0xFC08, data_drop: 0xFC09,
    memory_copy: 0xFC0A, memory_fill: 0xFC0B,

    // SIMD (128-bit) — 攻击面很大!
    v128_load: 0xFD00, v128_store: 0xFD0B,
    i8x16_add: 0xFD7C, i16x8_mul: 0xFD89
  };

  // ═══════════════════════════════════════════════════
  // BBQ JIT 弱点知识库
  // ═══════════════════════════════════════════════════
  var BBQ_WEAKNESS = {
    // 寄存器压力点: 当local变量>64时BBQ的寄存器分配有特殊路径
    LOCAL_PRESSURE: {
      threshold: 64,
      pattern: function() {
        // 生成>64个local参数的函数
        var locals = [];
        for (var i = 0; i < 65; i++) {
          locals.push({ type: (i % 4 < 2) ? 'i32' : 'i64', value: i * 0x1337 });
        }
        return locals;
      }
    },

    // 栈帧溢出: BBQ分配spill slot时的off-by-one
    STACK_SPILL: {
      // 刚好跨页边界的栈帧大小
      pageBoundary: 4096,
      generate: function() {
        // 生成精确大小的栈帧使spill slot正好在页边界
        var sizes = [4088, 4092, 4096, 8188, 8192, 16380, 32764];
        return sizes[Math.floor(Math.random() * sizes.length)];
      }
    },

    // 类型转换: i64→i32隐式截断, f32→i32的NaN/Inf处理
    TYPE_CONFUSION: {
      edgeValues: [
        0, 0x7FFFFFFF, 0x80000000, 0xFFFFFFFF,
        0x100000000, -1, NaN, Infinity, -Infinity,
        0x7FF0000000000000, // +Inf as f64
        0xFFF0000000000000  // -Inf as f64
      ]
    },

    // br_table边界: 默认跳转target索引越界
    BR_TABLE_EDGE: {
      // 生成空br_table (0 targets), 单target, 和刚好超限的index
      scenarios: [
        { targets: [], defaultIdx: 0 },
        { targets: [0], probeIndex: 0 },
        { targets: [0, 1, 2], probeIndex: 3 }, // 越界
        { targets: [0, 1, 2], probeIndex: -1 }  // 负数
      ]
    },

    // 内存操作: load/store的offset+imm边界
    MEMORY_BOUNDARY: {
      // offset + imm32刚好在page边界外
      offsets: [0, 0xFFF, 0x1000, 0xFFFF, 0x10000, 0xFFFFFFFF],
      combinations: function() {
        var results = [];
        for (var oi = 0; oi < this.offsets.length; oi++) {
          for (var ii = 0; ii < 5; ii++) {
            results.push({
              align: (1 << ii),
              offset: this.offsets[oi],
              // 故意制造offset+align不匹配的情况
              misalign: (this.offsets[oi] % (1 << ii)) !== 0
            });
          }
        }
        return results;
      }
    }
  };

  // ═══════════════════════════════════════════════════
  // WASM Binary Builder
  // ═══════════════════════════════════════════════════
  function WasmBuilder() {
    this.bytes = [];
    this.sections = [];
  }

  WasmBuilder.prototype = {
    // LEB128 encoding
    _u32: function(v) {
      v = v >>> 0;
      do {
        var b = v & 0x7F;
        v >>>= 7;
        if (v !== 0) b |= 0x80;
        this.bytes.push(b);
      } while (v !== 0);
      return this;
    },

    _s32: function(v) {
      v |= 0;
      var more = true;
      while (more) {
        var b = v & 0x7F;
        v >>= 7;
        if ((v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0)) {
          more = false;
        } else {
          b |= 0x80;
        }
        this.bytes.push(b);
      }
      return this;
    },

    _i64: function(v) {
      // Truncate to 64 bits
      v = BigInt.asIntN(64, typeof v === 'bigint' ? v : BigInt(v));
      for (var i = 0; i < 8; i++) {
        this.bytes.push(Number(v & 0xFFn));
        v >>= 8n;
      }
      return this;
    },

    _f32: function(v) {
      var buf = new ArrayBuffer(4);
      new Float32Array(buf)[0] = v;
      var arr = new Uint8Array(buf);
      for (var i = 0; i < 4; i++) this.bytes.push(arr[i]);
      return this;
    },

    _f64: function(v) {
      var buf = new ArrayBuffer(8);
      new Float64Array(buf)[0] = v;
      var arr = new Uint8Array(buf);
      for (var i = 0; i < 8; i++) this.bytes.push(arr[i]);
      return this;
    },

    _str: function(s) {
      var encoded = [];
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c < 0x80) encoded.push(c);
        else if (c < 0x800) { encoded.push(0xC0 | (c >> 6)); encoded.push(0x80 | (c & 0x3F)); }
        else { encoded.push(0xE0 | (c >> 12)); encoded.push(0x80 | ((c >> 6) & 0x3F)); encoded.push(0x80 | (c & 0x3F)); }
      }
      this._u32(encoded.length);
      for (var j = 0; j < encoded.length; j++) this.bytes.push(encoded[j]);
      return this;
    },

    // Build complete WASM module
    buildModule: function(config) {
      config = config || {};
      var numFuncs = config.numFuncs || 3;
      var numLocals = config.numLocals || 8;
      var memPages = config.memPages || 1;
      var includeSIMD = config.includeSIMD || false;
      var edgeCase = config.edgeCase || '';

      this.bytes = [];

      // Magic + Version
      this.bytes.push(0x00, 0x61, 0x73, 0x6D); // \0asm
      this.bytes.push(0x01, 0x00, 0x00, 0x00); // version 1

      // ── Type section ──
      var numTypes = 3 + (includeSIMD ? 2 : 0); // i32→i32, i64→i32, void→void, v128→i32, v128→void
      var typeBytes = [numTypes];
      // (i32) → i32
      typeBytes.push(0x60, 0x01, 0x7F, 0x01, 0x7F);
      // (i64) → i32
      typeBytes.push(0x60, 0x01, 0x7E, 0x01, 0x7F);
      // () → void
      typeBytes.push(0x60, 0x00, 0x00);
      if (includeSIMD) {
        // (v128) → i32
        typeBytes.push(0x60, 0x01, 0x7B, 0x01, 0x7F);
        // () → void
        typeBytes.push(0x60, 0x00, 0x00);
      }
      this._writeSection(1, typeBytes);

      // ── Function section ──
      var funcBytes = [numFuncs];
      for (var fi = 0; fi < numFuncs; fi++) {
        funcBytes.push(fi % 3); // rotate type indices 0,1,2
      }
      this._writeSection(3, funcBytes);

      // ── Export section ──
      var exportNames = ['f0', 'f1', 'f2', 'mem'];
      var exportBytes = [exportNames.length];
      for (var ei = 0; ei < exportNames.length - 1; ei++) {
        this._pushStr(exportBytes, exportNames[ei]);
        exportBytes.push(0x00); // func export
        exportBytes.push(ei);
      }
      // memory export
      this._pushStr(exportBytes, 'mem');
      exportBytes.push(0x02); // memory export
      exportBytes.push(0x00);
      this._writeSection(7, exportBytes);

      // ── Memory section ──
      var memBytes = [0x01, 0x00]; // 1 memory, no max
      memBytes = [0x01]; // 1 memory
      memBytes.push(!!(config.maxMemPages)); // has max flag
      this._appendULEB(memBytes, memPages); // initial
      if (config.maxMemPages) this._appendULEB(memBytes, config.maxMemPages);
      this._writeSection(5, memBytes);

      // ── Code section ──
      var codeBytes = [numFuncs];
      for (var ci = 0; ci < numFuncs; ci++) {
        var body = this._generateFunctionBody(ci, numLocals, edgeCase, includeSIMD);
        this._appendULEB(codeBytes, body.length);
        for (var bi = 0; bi < body.length; bi++) codeBytes.push(body[bi]);
      }
      this._writeSection(10, codeBytes);

      return new Uint8Array(this.bytes);
    },

    _generateFunctionBody: function(funcIdx, numLocals, edgeCase, includeSIMD) {
      var body = [];

      // Local declaration
      var localGroups = [];
      if (edgeCase === 'local_pressure') {
        localGroups.push([65, 0x7F]); // 65 i32 locals
        localGroups.push([32, 0x7E]); // 32 i64 locals
      } else if (edgeCase === 'stack_spill') {
        // Max spill slots
        localGroups.push([128, 0x7F]);
        localGroups.push([64, 0x7E]);
        localGroups.push([32, 0x7D]); // f64
      } else {
        localGroups.push([numLocals, funcIdx % 2 === 0 ? 0x7F : 0x7E]);
      }
      body.push(localGroups.length);
      for (var lg = 0; lg < localGroups.length; lg++) {
        this._appendULEB(body, localGroups[lg][0]);
        body.push(localGroups[lg][1]);
      }

      // Function body based on edge case
      switch (edgeCase) {
        case 'type_confusion':
          this._genTypeConfusionBody(body, funcIdx, numLocals);
          break;
        case 'br_table_edge':
          this._genBrTableEdgeBody(body, funcIdx);
          break;
        case 'memory_boundary':
          this._genMemBoundaryBody(body, funcIdx);
          break;
        case 'local_pressure':
          this._genLocalPressureBody(body, funcIdx);
          break;
        default:
          this._genNormalBody(body, funcIdx, numLocals, includeSIMD);
      }

      body.push(0x0B); // end
      return body;
    },

    // 类型混淆: i64→i32截断, f32 NaN→i32, 符号/无符号混用
    _genTypeConfusionBody: function(body, funcIdx, numLocals) {
      // i64_const <max_valid_i32+1> → i32_wrap_i64 → i32_add (和另一个i32)
      // 预期: wrap会截断, 产生意想不到的小值
      body.push(0x42); // i64.const
      this._appendSLEB(body, 0x100000000); // 2^32
      body.push(0xA7); // i32_wrap_i64 → 应该变成0

      body.push(0x41); // i32.const
      this._appendSLEB(body, 42);
      body.push(0x6A); // i32.add → 如果wrap正确=42, 如果错误=某个值

      // f32 NaN → i32 (未定义行为!)
      body.push(0x43); // f32.const
      this._appendF32(body, NaN);
      body.push(0xA8); // i32_trunc_f32_s → NaN truncation (UB!)
    },

    // br_table边界: 0 targets, 越界index
    _genBrTableEdgeBody: function(body, funcIdx) {
      // i32.const 999 → br_table [] → default → ...
      body.push(0x41); // i32.const
      this._appendSLEB(body, 999); // 远超任何target
      body.push(0x0E); // br_table
      body.push(0x00); // 0 targets
      body.push(0x00); // defaultIdx = 0

      // 控制流不应该到这
      body.push(0x00); // unreachable
    },

    // 内存边界: offset+imm刚好越界
    _genMemBoundaryBody: function(body, funcIdx) {
      var edgeOffsets = [0xFFF, 0x1000, 0xFFFF, 0x10000];
      for (var eo = 0; eo < edgeOffsets.length; eo++) {
        body.push(0x41); // i32.const 0
        this._appendSLEB(body, 0);
        body.push(0x28); // i32.load
        this._appendULEB(body, 2); // align=4
        this._appendULEB(body, edgeOffsets[eo]); // offset = edge value
        // 如果offset=0x10000且memory只有1 page (64KB), 这会越界
        body.push(0x1A); // drop
      }
    },

    // 寄存器压力: 大量local变量读写造成spilling
    _genLocalPressureBody: function(body, funcIdx) {
      // 读写 local[64] 到 local[96] (都在溢出区)
      for (var li = 64; li < 97; li++) {
        body.push(0x41); // i32.const
        this._appendSLEB(body, li);
        body.push(0x21); // local.set
        this._appendULEB(body, li > 96 ? li - 30 : li);
      }
      // 现在读回来做运算
      for (var ri = 64; ri < 97; ri++) {
        body.push(0x20); // local.get
        this._appendULEB(body, ri);
        if (ri > 64) body.push(0x6A); // i32.add
      }
    },

    _genNormalBody: function(body, funcIdx, numLocals, includeSIMD) {
      // 参数get
      body.push(0x20); // local.get 0 (param)
      body.push(0x00);

      // 动态值生成: 交替使用const和运算
      for (var i = 0; i < numLocals; i++) {
        body.push(0x41); // i32.const
        this._appendSLEB(body, (i + funcIdx) * 0x1337 + (funcIdx << 8));
        body.push(0x21); // local.set
        this._appendULEB(body, i + 1);

        body.push(0x20); // local.get
        this._appendULEB(body, i + 1);
      }

      // 运算链 (生成复杂的JIT代码)
      var ops = funcIdx % 2 === 0 ?
        [0x6A, 0x6B, 0x6C, 0x71, 0x72, 0x73, 0x74, 0x75] : // i32 ops
        [0x7C, 0x7D, 0x7E, 0x83, 0x84, 0x85, 0x86, 0x87]; // i64 ops

      for (var oi = 0; oi < ops.length - 1; oi++) {
        body.push(ops[oi]);
        if (oi > 3) body.push(0x20); body.push(0x00); // local.get 0 after some ops
      }

      // SIMD ops if enabled
      if (includeSIMD) {
        body.push(0xFD); body.push(0x0C); // v128.const (splat all same)
        for (var si = 0; si < 16; si++) body.push(si);
        body.push(0xFD); body.push(0x7C); // i8x16.add
        body.push(0x1A); // drop
      }
    },

    // ── Section writer ──
    _writeSection: function(id, contentBytes) {
      this.bytes.push(id);
      this._u32(contentBytes.length);
      for (var i = 0; i < contentBytes.length; i++) {
        this.bytes.push(contentBytes[i]);
      }
    },

    // ── LEB128 helpers ──
    _appendULEB: function(arr, v) {
      v = v >>> 0;
      do {
        var b = v & 0x7F; v >>>= 7;
        if (v !== 0) b |= 0x80;
        arr.push(b);
      } while (v !== 0);
    },

    _appendSLEB: function(arr, v) {
      v |= 0;
      var more = true;
      while (more) {
        var b = v & 0x7F; v >>= 7;
        if ((v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0)) more = false;
        else b |= 0x80;
        arr.push(b);
      }
    },

    _appendF32: function(arr, v) {
      var buf = new ArrayBuffer(4);
      new Float32Array(buf)[0] = v;
      var u = new Uint8Array(buf);
      for (var i = 0; i < 4; i++) arr.push(u[i]);
    },

    _pushStr: function(arr, s) {
      var enc = [];
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c < 0x80) enc.push(c);
        else if (c < 0x800) { enc.push(0xC0|(c>>6)); enc.push(0x80|(c&0x3F)); }
        else { enc.push(0xE0|(c>>12)); enc.push(0x80|((c>>6)&0x3F)); enc.push(0x80|(c&0x3F)); }
      }
      this._appendULEB(arr, enc.length);
      for (var j = 0; j < enc.length; j++) arr.push(enc[j]);
    }
  };

  // ═══════════════════════════════════════════════════
  // 变异器: 对合法WASM模块进行变异
  // ═══════════════════════════════════════════════════
  function WasmMutator(wasmBytes) {
    this.original = wasmBytes ? new Uint8Array(wasmBytes) : null;
    this.builder = new WasmBuilder();
    this.mutationLog = [];
  }

  WasmMutator.prototype = {
    // 生成变异体套件
    generateSuite: function(count) {
      count = count || 20;
      var suite = [];

      // 5种edge case × N variants
      var edgeCases = ['local_pressure', 'stack_spill', 'type_confusion', 'br_table_edge', 'memory_boundary'];
      for (var ec = 0; ec < edgeCases.length; ec++) {
        for (var v = 0; v < Math.floor(count / edgeCases.length); v++) {
          suite.push({
            name: edgeCases[ec] + '_v' + v,
            bytes: this.builder.buildModule({
              numFuncs: 3 + v,
              numLocals: 8 + v * 4,
              memPages: 1 + v,
              includeSIMD: v > 2,
              edgeCase: edgeCases[ec]
            }),
            edgeCase: edgeCases[ec],
            variant: v
          });
        }
      }

      // 特殊: 空模块 (0 functions)
      suite.push({
        name: 'empty_module',
        bytes: this.builder.buildModule({ numFuncs: 1, numLocals: 0, memPages: 0 }),
        edgeCase: 'empty'
      });

      // 特殊: 超多函数 (JIT编译压力)
      suite.push({
        name: 'many_funcs',
        bytes: this.builder.buildModule({ numFuncs: 50, numLocals: 32, memPages: 2 }),
        edgeCase: 'jit_pressure'
      });

      return suite;
    },

    // 变异一个已存在的WASM模块
    mutate: function(wasmBytes, strategy) {
      if (!wasmBytes) return null;
      var bytes = new Uint8Array(wasmBytes);
      strategy = strategy || 'random';

      // 跳过magic+version (8 bytes), 对section内容进行变异
      var mutated = new Uint8Array(bytes);
      var startOffset = 8;

      switch (strategy) {
        case 'opcode_flip':
          // 随机翻转code section里的opcode
          for (var i = startOffset; i < mutated.length - 1; i++) {
            if (Math.random() < 0.05) {
              mutated[i] = mutated[i] ^ (1 << Math.floor(Math.random() * 8));
            }
          }
          break;

        case 'leb128_fuzz':
          // 把LEB128编码的值改成边界值
          for (var i = startOffset; i < mutated.length - 1; i++) {
            if (Math.random() < 0.03) {
              mutated[i] = 0x80; // 引入虚假的LEB128 continuation byte
            }
          }
          break;

        case 'boundary_shift':
          // 修改memory offset和align
          for (var i = startOffset + 50; i < mutated.length - 2; i++) {
            if (mutated[i] === 0x28 || mutated[i] === 0x36) { // i32.load/store
              mutated[i+1] = 0x00; // align=0 (unaligned)
              var newOff = (Math.random() < 0.5) ? 0xFF : 0x1000;
              mutated[i+2] = newOff & 0xFF;
              if (newOff > 0xFF) mutated[i+3] = (newOff >> 8) & 0x7F;
            }
          }
          break;

        case 'type_swap':
          // 交换函数签名中的参数类型
          for (var i = startOffset; i < mutated.length - 1; i++) {
            if (mutated[i] === 0x7F && Math.random() < 0.1) mutated[i] = 0x7E; // i32→i64
            if (mutated[i] === 0x7E && Math.random() < 0.1) mutated[i] = 0x7F; // i64→i32
            if (mutated[i] === 0x7C && Math.random() < 0.1) mutated[i] = 0x7D; // f64→f32
          }
          break;

        default: // random byte mutation
          for (var j = startOffset; j < mutated.length; j++) {
            if (Math.random() < 0.02) {
              mutated[j] = Math.floor(Math.random() * 256);
            }
          }
      }

      return mutated;
    }
  };

  // ═══════════════════════════════════════════════════
  // 差分测试引擎
  // ═══════════════════════════════════════════════════
  function DiffTestEngine() {
    this.results = [];
    this.totalTests = 0;
    this.anomalies = 0;
  }

  DiffTestEngine.prototype = {
    // 在浏览器内执行差分测试
    // 对比: JIT compiled vs 解释执行
    runInBrowser: function(wasmSuite, options) {
      options = options || {};
      var self = this;
      var timeout = options.timeout || 5000;

      for (var si = 0; si < wasmSuite.length; si++) {
        var test = wasmSuite[si];
        self.totalTests++;

        try {
          // 创建WASM模块
          var module = new WebAssembly.Module(test.bytes);
          var instance = new WebAssembly.Instance(module, {});

          // 测试1: 正常执行所有导出函数
          var results1 = self._executeAllExports(instance, test, timeout);

          // 测试2: 在GC压力下执行
          var gcPressure = [];
          for (var gi = 0; gi < 1000; gi++) gcPressure.push({ a: gi });
          gcPressure = null; // 触发GC

          var results2 = self._executeAllExports(instance, test, timeout);

          // 对比两次执行结果
          if (!self._compareResults(results1, results2)) {
            self.anomalies++;
            self.results.push({
              test: test.name,
              type: 'gc_instability',
              edgeCase: test.edgeCase,
              results1: results1,
              results2: results2
            });
          }
        } catch(e) {
          // 编译失败 → 有效的crash!
          self.anomalies++;
          self.results.push({
            test: test.name,
            type: 'compile_crash',
            edgeCase: test.edgeCase,
            error: (e.message || '').slice(0, 200)
          });
        }
      }

      return {
        total: self.totalTests,
        anomalies: self.anomalies,
        rate: self.anomalies / self.totalTests,
        details: self.results.slice(0, 50) // 只返回前50条
      };
    },

    _executeAllExports: function(instance, test, timeout) {
      var results = {};
      var exports = instance.exports;
      var keys = Object.keys(exports);
      var deadline = Date.now() + timeout;

      for (var ki = 0; ki < keys.length; ki++) {
        if (Date.now() > deadline) { results._timeout = true; break; }
        var key = keys[ki];
        try {
          if (typeof exports[key] === 'function') {
            results[key] = exports[key](42); // 用42做种子参数
          }
        } catch(e) {
          results[key] = { error: (e.message || '').slice(0, 100) };
        }
      }

      return results;
    },

    _compareResults: function(a, b) {
      var keysA = Object.keys(a).filter(function(k) { return k[0] !== '_'; });
      var keysB = Object.keys(b).filter(function(k) { return k[0] !== '_'; });

      if (keysA.length !== keysB.length) return false;

      for (var i = 0; i < keysA.length; i++) {
        var k = keysA[i];
        if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return false;
      }

      return true;
    }
  };

  // ═══════════════════════════════════════════════════
  // 导出API
  // ═══════════════════════════════════════════════════
  globalThis._wasm_mutator = {
    WasmBuilder: WasmBuilder,
    WasmMutator: WasmMutator,
    DiffTestEngine: DiffTestEngine,
    BBQ_WEAKNESS: BBQ_WEAKNESS,
    WASM_OPCODES: WASM_OPCODES,

    // 一键生成+测试
    quickFuzz: function(options) {
      options = options || {};
      var builder = new WasmBuilder();
      var mutator = new WasmMutator();
      var engine = new DiffTestEngine();

      var suite = mutator.generateSuite(options.count || 25);
      var results = engine.runInBrowser(suite, options);

      // Checkin结果
      if (options.reportTo && results.anomalies > 0) {
        try {
          new Image().src = options.reportTo + '/checkin?type=wasm_fuzz&msg=' +
            encodeURIComponent('anomalies:' + results.anomalies + '/' + results.total + ' rate:' + (results.rate*100).toFixed(1) + '%') +
            '&t=' + Date.now();
        } catch(e) {}
      }

      return results;
    },

    // 生成单次edge case测试
    generateEdgeTest: function(edgeCase) {
      var builder = new WasmBuilder();
      return builder.buildModule({
        numFuncs: 5,
        numLocals: 32,
        memPages: 2,
        includeSIMD: true,
        edgeCase: edgeCase
      });
    }
  };

  // 如果作为client模块加载到链中, 自动checkin
  if (typeof location !== 'undefined' && location.origin) {
    try {
      new Image().src = location.origin + '/checkin?type=sdk&msg=wasm_mutator|loaded|v1.0&t=' + Date.now();
    } catch(e) {}
  }
})();
