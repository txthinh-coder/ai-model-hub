import { useState } from 'react';
import { BookOpen, Cpu, Eye, Film, Sparkles, Terminal, X, Zap } from 'lucide-react';

interface ModelGuide {
  name: string;
  tag: string;
  strength: string;
  bestFor: string;
}

interface ProviderGuide {
  id: string;
  title: string;
  color: string;
  summary: string;
  models: ModelGuide[];
}

const TASK_MATRIX = [
  { task: 'Đọc video YouTube (cả hình & tiếng)', pick: 'Gemini (gemini-3.8-flash / 3.5-flash-lite)', icon: Film },
  { task: 'Đọc ảnh, screenshot, biểu đồ (Vision)', pick: 'Gemini Flash · Nemotron-VL · Llama-3.2-Vision', icon: Eye },
  { task: 'Trả lời siêu nhanh / tóm tắt tức thì', pick: 'Groq (gpt-oss-120b, qwen3.8-27b) · Gemini Flash-Lite', icon: Zap },
  { task: 'Lập trình, phân tích repo GitHub, HTML/JS', pick: 'qwen3.8-27b · qwen2.5-coder-32b · gemini-3.1-pro', icon: Terminal },
  { task: 'Suy luận sâu, viết báo cáo đề tài dài', pick: 'gemini-3.1-pro · kimi-k3.1-pro · mistral-large-4', icon: Sparkles },
  { task: 'Bảo mật tuyệt đối / chạy offline 100%', pick: 'Ollama Local (qwen2.5:3b)', icon: Cpu },
];

const GUIDES: ProviderGuide[] = [
  {
    id: 'gemini',
    title: 'Google Gemini',
    color: '#4285F4',
    summary: 'Mạnh nhất về đa phương thức (văn bản + ảnh + video YouTube) và cửa sổ ngữ cảnh dài để đọc PDF/báo cáo lớn.',
    models: [
      { name: 'gemini-3.8-flash / 3.7-flash', tag: 'Đa năng · Đa phương thức', strength: 'Cân bằng tốc độ và độ thông minh, đọc tốt ảnh, tài liệu dài và xem trực tiếp link YouTube.', bestFor: 'Chat hàng ngày, phân tích tài liệu PDF/PPTX, đọc link YouTube.' },
      { name: 'gemini-3.5-flash-lite / 3.1-flash-lite', tag: 'Siêu nhẹ · Nhanh', strength: 'Phản hồi rất nhanh, ít bị quá tải (lỗi 503) hơn bản Flash chính.', bestFor: 'Dịch thuật, tóm tắt nhanh, trích xuất thông tin ngắn.' },
      { name: 'gemini-3.1-pro-preview / 2.5-pro', tag: 'Suy luận sâu', strength: 'Hiểu ngữ cảnh phức tạp, lập trình và phân tích chuyên sâu tốt nhất nhóm Gemini.', bestFor: 'Viết báo cáo đề tài, phân tích kiến trúc code, bài toán khó.' },
      { name: 'gemma-4-31b-it / 26b-a4b-it', tag: 'Model mở · Ổn định', strength: 'Chạy ổn định khi dòng Gemini chính đang quá tải.', bestFor: 'Dự phòng khi Gemini Flash báo 503.' },
    ],
  },
  {
    id: 'groq',
    title: 'Groq (LPU Siêu tốc độ)',
    color: '#F55036',
    summary: 'Chuyên tốc độ phản hồi cực nhanh (hàng trăm token/giây), có suy luận từng bước và tích hợp Whisper chuyển giọng nói.',
    models: [
      { name: 'openai/gpt-oss-120b', tag: 'Nhanh · Suy luận', strength: 'Model lớn 120B nhưng chạy cực nhanh, có khối suy luận logic rõ ràng.', bestFor: 'Hỏi đáp tổng hợp, phân tích nhanh, viết nội dung.' },
      { name: 'qwen/qwen3.8-27b', tag: 'Code · Tiếng Việt tốt', strength: 'Viết tiếng Việt tự nhiên, mạnh về code, toán và cấu trúc dữ liệu.', bestFor: 'Đọc code GitHub/HTML, giải thích kỹ thuật, viết script.' },
      { name: 'openai/gpt-oss-20b', tag: 'Siêu tốc', strength: 'Nhẹ hơn bản 120B, độ trễ cực thấp.', bestFor: 'Tác vụ ngắn, kiểm thử nhanh.' },
      { name: 'whisper-large-v3-turbo (chạy ngầm)', tag: 'Audio/Video → Text', strength: 'Tự động kích hoạt khi bạn đính kèm file .wav, .mp3, .mp4 để chuyển lời thoại thành chữ.', bestFor: 'Tóm tắt ghi âm cuộc họp, bài giảng, video ngắn.' },
    ],
  },
  {
    id: 'openrouter',
    title: 'OpenRouter (free)',
    color: '#8B5CF6',
    summary: 'Tổng hợp nhiều model miễn phí từ nhiều hãng qua 1 cổng duy nhất, có sẵn cả model Vision (-vl) và Reasoning.',
    models: [
      { name: 'openrouter/free', tag: 'Tự động chọn', strength: 'Tự định tuyến sang model miễn phí đang rảnh nhất.', bestFor: 'Dùng nhanh khi không muốn tự chọn model.' },
      { name: 'google/gemma-4-31b-it:free', tag: 'Cân bằng', strength: 'Trả lời mạch lạc, ít lỗi định dạng Markdown.', bestFor: 'Tóm tắt tài liệu, viết báo cáo, hỏi đáp chung.' },
      { name: 'nvidia/nemotron-3.5-super-vl:free', tag: 'Vision (Đọc ảnh)', strength: 'Hỗ trợ đọc hình ảnh, giao diện, biểu đồ chụp màn hình.', bestFor: 'Phân tích ảnh chụp màn hình, sơ đồ, giao diện web.' },
      { name: 'nvidia/nemotron-3-ultra-550b-a55b:free', tag: 'Siêu lớn · Suy luận', strength: 'Kích thước tham số rất lớn, suy luận nhiều bước.', bestFor: 'Phân tích phức tạp (lưu ý tốc độ chậm hơn bản lightning).' },
    ],
  },
  {
    id: 'nvidia',
    title: 'NVIDIA NIM',
    color: '#76B900',
    summary: 'Cung cấp nhiều model cỡ lớn miễn phí để thử nghiệm, phù hợp tác vụ nặng không yêu cầu phản hồi tức thì.',
    models: [
      { name: 'z-ai/glm-5.3-flash', tag: 'Nhanh · Tiếng Việt', strength: 'Phản hồi nhanh nhất trong nhóm NVIDIA, xử lý tiếng Việt tốt.', bestFor: 'Chat tổng hợp, tóm tắt tài liệu.' },
      { name: 'moonshotai/kimi-k3.1-pro / mistral-large-4', tag: 'Báo cáo · Ngữ cảnh dài', strength: 'Chuyên viết phân tích dài, tổng hợp nhiều nguồn dữ liệu.', bestFor: 'Tổng hợp báo cáo đề tài, phân tích sâu.' },
      { name: 'nvidia/nemotron-3.5-super-vl-120b-a12b', tag: 'Vision · Suy luận', strength: 'Đọc ảnh và suy luận chi tiết.', bestFor: 'Phân tích ảnh chụp màn hình, tài liệu dạng ảnh.' },
    ],
  },
  {
    id: 'cloudflare',
    title: 'Cloudflare Workers AI',
    color: '#F38020',
    summary: 'Chạy ổn định trên hạ tầng edge của Cloudflare, ít lỗi kết nối, phù hợp dùng làm nguồn dự phòng tin cậy.',
    models: [
      { name: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', tag: 'Ổn định · Nhanh', strength: 'Model 70B tối ưu FP8 chạy nhanh và ổn định.', bestFor: 'Chat hàng ngày, tóm tắt văn bản.' },
      { name: '@cf/qwen/qwen2.5-coder-32b-instruct', tag: 'Chuyên Code', strength: 'Tối ưu riêng cho lập trình, HTML/CSS/JS/Python/SQL.', bestFor: 'Đọc code, sửa lỗi, sinh mã.' },
      { name: '@cf/meta/llama-3.2-11b-vision-instruct', tag: 'Vision (Đọc ảnh)', strength: 'Nhận diện nội dung ảnh đính kèm.', bestFor: 'Hỏi đáp về ảnh đơn giản.' },
    ],
  },
  {
    id: 'ollama',
    title: 'Ollama (Local)',
    color: '#94A3B8',
    summary: 'Chạy trực tiếp trên máy tính của bạn: 100% riêng tư, không gửi dữ liệu ra internet, không tốn quota API.',
    models: [
      { name: 'qwen2.5:3b (hoặc model đã cài)', tag: 'Offline · Bảo mật', strength: 'Dữ liệu nằm hoàn toàn trên máy, không giới hạn lượt gọi.', bestFor: 'Thử nghiệm nội bộ, tóm tắt file nhạy cảm (lưu ý bản 3B không phù hợp suy luận quá phức tạp hoặc file quá dài).' },
    ],
  },
];

export default function ModelHelpModal({ open, onClose, initialProvider }: { open: boolean; onClose: () => void; initialProvider?: string }) {
  const [filter, setFilter] = useState<string>(initialProvider || 'all');
  if (!open) return null;

  const list = filter === 'all' ? GUIDES : GUIDES.filter((g) => g.id === filter);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="card flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden border-cyan-400/30" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-indigo-500/25 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BookOpen size={18} className="text-cyan-300" />
            <h2 className="text-base font-bold text-cyan-100">Hướng dẫn vai trò & cách chọn Model AI hiệu quả</h2>
          </div>
          <button onClick={onClose} className="btn-ghost p-1.5"><X size={18} /></button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Bảng chọn nhanh theo tác vụ */}
          <div className="rounded-xl border border-cyan-500/25 bg-[#060919]/80 p-4">
            <div className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-cyan-300">Chọn nhanh theo tác vụ</div>
            <div className="grid gap-2 md:grid-cols-2">
              {TASK_MATRIX.map((item) => (
                <div key={item.task} className="flex items-start gap-2.5 rounded-lg border border-indigo-500/20 bg-indigo-950/25 px-3 py-2 text-xs">
                  <item.icon size={15} className="mt-0.5 shrink-0 text-cyan-400" />
                  <div>
                    <div className="font-medium text-slate-200">{item.task}</div>
                    <div className="text-cyan-300/90">{item.pick}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bộ lọc theo nhà cung cấp */}
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => setFilter('all')} className={`rounded-lg px-2.5 py-1 text-xs ${filter === 'all' ? 'bg-cyan-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}>
              Tất cả (6)
            </button>
            {GUIDES.map((g) => (
              <button key={g.id} onClick={() => setFilter(g.id)} className={`rounded-lg px-2.5 py-1 text-xs ${filter === g.id ? 'bg-cyan-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-slate-200'}`}>
                {g.title}
              </button>
            ))}
          </div>

          {/* Chi tiết từng nhà cung cấp & model */}
          <div className="space-y-4">
            {list.map((g) => (
              <div key={g.id} className="rounded-xl border border-indigo-500/25 bg-[#060919]/75 p-4">
                <div className="flex items-center gap-2">
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />
                  <h3 className="font-bold text-slate-100">{g.title}</h3>
                </div>
                <p className="mt-1 text-xs text-slate-400">{g.summary}</p>
                <div className="mt-3 grid gap-2.5">
                  {g.models.map((m) => (
                    <div key={m.name} className="rounded-lg border border-indigo-500/20 bg-slate-950/60 p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-cyan-300">{m.name}</span>
                        <span className="rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 text-[10px] text-indigo-200">{m.tag}</span>
                      </div>
                      <div className="mt-1.5 text-slate-300"><b className="text-slate-200">Điểm mạnh:</b> {m.strength}</div>
                      <div className="mt-0.5 text-slate-400"><b className="text-slate-300">Nên dùng khi:</b> {m.bestFor}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
