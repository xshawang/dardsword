/**
 * ios26_webcore.js — iOS 26 beta 占位 WebCore/dyld offset（源自 iPhone16,1_22F76）
 * 真机需按 build 替换；此处保证 dlopen/fcall 链字段齐全可跑通编排。
 */
(function () {
  'use strict';

  var WEBCORE_FALLBACK_22F76 = {
    AVFAudio__AVLoadSpeechSynthesisImplementation_onceToken: '0x1edae38d8',
    AVFAudio__OBJC_CLASS__AVSpeechSynthesisMarker: '0x1edae33c0',
    AVFAudio__OBJC_CLASS__AVSpeechSynthesisProviderRequest: '0x1edae3320',
    AVFAudio__OBJC_CLASS__AVSpeechSynthesisVoice: '0x1edae3370',
    AVFAudio__OBJC_CLASS__AVSpeechUtterance: '0x1edae2768',
    AVFAudio__cfstr_SystemLibraryTextToSpeech: '0x1f195f658',
    AXCoreUtilities__DefaultLoader: '0x1eb7c0be0',
    CFNetwork__gConstantCFStringValueTable: '0x1ee9366e0',
    CMPhoto__CMPhotoCompressionCreateContainerFromImageExt: '0x1ac3ee428',
    CMPhoto__CMPhotoCompressionCreateDataContainerFromImage: '0x1ac3ee580',
    CMPhoto__CMPhotoCompressionSessionAddAuxiliaryImage: '0x1ac3bdcb8',
    CMPhoto__CMPhotoCompressionSessionAddAuxiliaryImageFromDictionaryRepresentation: '0x1ac3be1e4',
    CMPhoto__CMPhotoCompressionSessionAddCustomMetadata: '0x1ac3be748',
    CMPhoto__CMPhotoCompressionSessionAddExif: '0x1ac3be304',
    CMPhoto__kCMPhotoTranscodeOption_Strips: '0x1e80b1898',
    Foundation__NSBundleTables_bundleTables_value: '0x1ed8f0488',
    ImageIO__IIOLoadCMPhotoSymbols: '0x18865582c',
    ImageIO__gFunc_CMPhotoCompressionCreateContainerFromImageExt: '0x1ed9c2df0',
    ImageIO__gFunc_CMPhotoCompressionCreateDataContainerFromImage: '0x1ed9c2aa0',
    ImageIO__gFunc_CMPhotoCompressionSessionAddAuxiliaryImage: '0x1ed9c2aa8',
    ImageIO__gFunc_CMPhotoCompressionSessionAddAuxiliaryImageFromDictionaryRepresentation: '0x1ed9c2ab0',
    ImageIO__gFunc_CMPhotoCompressionSessionAddCustomMetadata: '0x1ed9c29f0',
    ImageIO__gFunc_CMPhotoCompressionSessionAddExif: '0x1ed9c2ab8',
    ImageIO__gImageIOLogProc: '0x1ee9c0960',
    JavaScriptCore__globalFuncParseFloat: '0x19a8755ec',
    JavaScriptCore__jitAllowList: '0x1edb424a0',
    JavaScriptCore__jitAllowList_once: '0x1edb422b8',
    MediaAccessibility__MACaptionAppearanceGetDisplayType: '0x1bac3d744',
    PerfPowerServicesReader_cstring: '0x2586dae60',
    Security__SecKeychainBackupSyncable_block_invoke: '0x18b5db688',
    Security__SecOTRSessionProcessPacketRemote_block_invoke: '0x18b5ef958',
    Security__gSecurityd: '0x1eb683d78',
    TextToSpeech__OBJC_CLASS__TtC12TextToSpeech27TTSMagicFirstPartyAudioUnit: '0x1edd91288',
    WebCore__DedicatedWorkerGlobalScope_vtable: '0x1f1380f70',
    WebCore__PAL_getPKContactClass: '0x1eda672b8',
    WebCore__TelephoneNumberDetector_phoneNumbersScanner_value: '0x1eb922ed0',
    WebCore__ZZN7WebCoreL29allScriptExecutionContextsMapEvE8contexts: '0x1eb8ddac8',
    WebCore__initPKContact_once: '0x1eda6fdf8',
    WebCore__initPKContact_value: '0x1eda6fe00',
    WebCore__softLinkDDDFACacheCreateFromFramework: '0x1eda6e5c0',
    WebCore__softLinkDDDFAScannerFirstResultInUnicharArray: '0x1eda6e5b8',
    WebCore__softLinkMediaAccessibilityMACaptionAppearanceGetDisplayType: '0x1eda6e5a0',
    WebCore__softLinkOTSVGOTSVGTableRelease: '0x1eeb4c548',
    dyld__RuntimeState_emptySlot: '0x1a9a79b6c',
    dyld__RuntimeState_vtable: '0x1f2875aa0',
    dyld__dlopen_from_lambda_ret: '0x1a9a37fc8',
    dyld__signPointer: '0x1a9a433e4',
    emptyString: '0x1edb18420',
    free_slabs: '0x1ed9a9bd0',
    gadget_control_1_ios184: '0x23f1202ec',
    gadget_control_2_ios184: '0x1ad86ec28',
    gadget_control_3_ios184: '0x21f28d150',
    gadget_loop_1_ios184: '0x1865fc18c',
    gadget_loop_2_ios184: '0x20d261da8',
    gadget_loop_3_ios184: '0x184d2df1c',
    gadget_set_all_registers_ios184: '0x20dfda16c',
    jsc_base: '0x19a45e000',
    libARI_cstring: '0x218aeb820',
    libGPUCompilerImplLazy__invoker: '0x23cec57e8',
    libGPUCompilerImplLazy_cstring: '0x23c00f870',
    libdyld__dlopen: '0x1ad8707b8',
    libdyld__dlsym: '0x1ad871a34',
    libdyld__gAPIs: '0x1ed5bc000',
    libsystem_c__atexit_mutex: '0x1ed8cf098',
    libsystem_kernel__thread_suspend: '0x1d3da91c0',
    libsystem_kernel__thread_terminate: '0x1d3d6f244',
    mach_task_self_ptr: '0x1ed8ce300',
    mainRunLoop: '0x1edb30020',
    pthread_create_jsc: '0x19bd2af30',
    pthread_exit: '0x20d2b5f10'
  };

  function parseHex(v) {
    if (typeof v === 'bigint') return v;
    if (typeof v === 'number') return BigInt(v);
    if (typeof v === 'string' && v.trim()) return BigInt(v);
    return null;
  }

  function mergeIOS26WorkerOffsets(baseOffsets, gadgets) {
    var out = {};
    var k;
    if (baseOffsets && typeof baseOffsets === 'object') {
      for (k in baseOffsets) {
        if (Object.prototype.hasOwnProperty.call(baseOffsets, k)) {
          out[k] = parseHex(baseOffsets[k]);
        }
      }
    }
    for (k in WEBCORE_FALLBACK_22F76) {
      if (Object.prototype.hasOwnProperty.call(WEBCORE_FALLBACK_22F76, k)) {
        if (out[k] === null || out[k] === undefined) {
          out[k] = parseHex(WEBCORE_FALLBACK_22F76[k]);
        }
      }
    }
    if (gadgets && typeof gadgets === 'object') {
      var gadgetMap = {
        gadget_control_1_ios184: 'load_x0_from_x1',
        gadget_control_2_ios184: 'deref_x0_plus_10',
        gadget_control_3_ios184: 'blr_x8',
        gadget_loop_1_ios184: 'epilogue',
        gadget_loop_2_ios184: 'ret_zero',
        gadget_loop_3_ios184: 'store_x0_to_x1',
        gadget_set_all_registers_ios184: 'add_x0_x1'
      };
      for (k in gadgetMap) {
        if (Object.prototype.hasOwnProperty.call(gadgetMap, k)) {
          var src = gadgetMap[k];
          if ((out[k] === null || out[k] === undefined) && gadgets[src] !== undefined) {
            out[k] = parseHex(gadgets[src]);
          }
        }
      }
    }
    return out;
  }

  function mergeIOS26ProfileOffsets(profile) {
    if (!profile || typeof profile !== 'object') return null;
    var base = profile.offsets || {};
    var merged = mergeIOS26WorkerOffsets(base, profile.gadgets || {});
    return merged;
  }

  if (typeof globalThis !== 'undefined') {
    globalThis.WEBCORE_FALLBACK_22F76 = WEBCORE_FALLBACK_22F76;
    globalThis.mergeIOS26WorkerOffsets = mergeIOS26WorkerOffsets;
    globalThis.mergeIOS26ProfileOffsets = mergeIOS26ProfileOffsets;
  }
})();
