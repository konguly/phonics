# Kokoro ONNX with an extra output: per-token durations (frames of 600 samples @ 24 kHz).
# Models: https://github.com/thewh1teagle/kokoro-onnx/releases (kokoro-v1.0.onnx, voices-v1.0.bin)
# Make kokoro-dur.onnx once:  python3 -c "import onnx;m=onnx.load('kokoro-v1.0.onnx');m.graph.output.append(onnx.helper.make_tensor_value_info('/encoder/Clip_output_0',1,None));onnx.save(m,'kokoro-dur.onnx')"
import os, numpy as np, onnxruntime as ort, json, soundfile as sf
import kokoro_onnx
M = os.environ.get('KOKORO_MODELS', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'models'))
cfg=json.load(open(os.path.join(os.path.dirname(kokoro_onnx.__file__), 'config.json')))
V=cfg['vocab']
_so = ort.SessionOptions()
if os.environ.get('ORT_THREADS'): _so.intra_op_num_threads = int(os.environ['ORT_THREADS']); _so.inter_op_num_threads = 1
sess=ort.InferenceSession(os.path.join(M, 'kokoro-dur.onnx'), _so)
voices=np.load(os.path.join(M, 'voices-v1.0.bin'))
def synth(ph, voice=os.environ.get('VOICE', 'bf_isabella'), speed=1.0):
    toks=[V[c] for c in ph if c in V]
    style=voices[voice][len(toks)]
    ids=np.array([[0,*toks,0]],dtype=np.int64)
    out=sess.run(None,{'tokens':ids,'style':style,'speed':np.array([speed],dtype=np.float32)})
    return out[0], out[1].reshape(-1), [c for c in ph if c in V]
if __name__=='__main__':
    a,d,t=synth('bˈʊk')
    print(len(a), d, d.sum(), len(a)/d.sum(), t)
