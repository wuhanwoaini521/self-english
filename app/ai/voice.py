"""Bailian Qwen realtime voice. The API key stays on the server."""

from __future__ import annotations

import asyncio
import base64
import json
from urllib.parse import quote

from . import settings

ALLOWED_MODELS = frozenset(
    {
        "qwen3.8-omni-flash-realtime",
        "qwen3.5-omni-flash-realtime",
        "qwen3.5-omni-plus-realtime",
        "qwen3-omni-flash-realtime",
        "qwen3-omni-flash-realtime-2025-09-15",
    }
)
ALLOWED_REGIONS = frozenset({"cn-beijing", "ap-southeast-1"})
MAX_CHUNK_CHARS = 16_000
MAX_TURN_BYTES = 16_000 * 2 * 20
MIN_TURN_BYTES = 3_200
SESSION_SECONDS = 90


def voice_available() -> bool:
    return realtime_url() is not None


def start_message() -> str:
    if not settings.voice_key():
        return "实时语音还没接入。现在不会发送录音。"
    if not _workspace_ok(settings.voice_workspace()):
        return "还差百炼业务空间 ID。在 .env 写上 SELF_ENGLISH_VOICE_WORKSPACE 后重启。现在不会发送录音。"
    if settings.voice_provider() not in ALLOWED_MODELS:
        return "这个实时模型还没接入。现在不会发送录音。"
    if settings.voice_region() not in ALLOWED_REGIONS:
        return "语音地域只接受北京或新加坡。现在不会发送录音。"
    return "实时语音还没接入。现在不会发送录音。"


def voice_status() -> dict:
    ready = voice_available()
    model = settings.voice_provider()
    return {
        "provider": "bailian" if settings.voice_key() else None,
        "model": model if model in ALLOWED_MODELS else None,
        "available": ready,
        "ready": ready,
        "label_zh": "开始说" if ready else "实时语音还没就绪",
        "detail_zh": (
            "按开始后，这一轮麦克风声音和本课任务会发给百炼，用来接话和听写。"
            "听不清时，回复里会重复更清楚的说法。这不是发音打分，录音不保存。按百炼音频用量计费。"
            if ready
            else start_message()
        ),
    }


def realtime_url() -> str | None:
    model = settings.voice_provider()
    workspace = settings.voice_workspace()
    region = settings.voice_region()
    if not settings.voice_key() or model not in ALLOWED_MODELS:
        return None
    if not _workspace_ok(workspace) or region not in ALLOWED_REGIONS:
        return None
    host = f"{workspace}.{region}.maas.aliyuncs.com"
    return f"wss://{host}/api-ws/v1/realtime?model={quote(model)}"


def session_update(lesson: dict) -> dict:
    return {
        "type": "session.update",
        "session": {
            "modalities": ["text", "audio"],
            "instructions": _instructions(lesson),
            "turn_detection": None,
            "input_audio_transcription": {"model": "qwen3-asr-flash-realtime"},
            "audio": {
                "input": {
                    "format": {
                        "type": "pcm",
                        "sample_rate": 16000,
                        "sample_format": "s16le",
                        "channels": 1,
                        "packing": "interleaved",
                        "channel_layout": "mono",
                    }
                },
                "output": {
                    "voice": "Tina",
                    "format": {"type": "pcm", "sample_rate": 24000},
                },
            },
        },
    }


class Turn:
    def __init__(self) -> None:
        self.bytes = 0
        self.committed = False


def client_events(payload: dict, turn: Turn) -> tuple[list[dict], str | None]:
    if not isinstance(payload, dict):
        return [], "语音消息格式不对。"
    kind = payload.get("type")
    if kind == "stop":
        return [{"type": "stop"}], None
    if turn.committed:
        return [], "这一轮已经送出。"
    if kind == "audio":
        audio = payload.get("audio")
        if not isinstance(audio, str) or not audio or len(audio) > MAX_CHUNK_CHARS:
            return [], "这一小段声音太长。"
        try:
            raw = base64.b64decode(audio, validate=True)
        except Exception:
            return [], "声音数据不对。"
        if not raw or len(raw) % 2:
            return [], "声音数据不对。"
        if turn.bytes + len(raw) > MAX_TURN_BYTES:
            return [], "这一轮太长了，先点说完。"
        turn.bytes += len(raw)
        return [{"type": "input_audio_buffer.append", "audio": audio}], None
    if kind == "commit":
        if turn.bytes < MIN_TURN_BYTES:
            return [], "说得太短了，再说一句。"
        turn.committed = True
        return [
            {"type": "input_audio_buffer.commit"},
            {"type": "response.create"},
        ], None
    return [], "不认识这个语音操作。"


def browser_event(event: dict) -> dict | None:
    if not isinstance(event, dict):
        return None
    kind = event.get("type")
    if kind == "conversation.item.input_audio_transcription.delta":
        delta = _clip(f"{event.get('text') or ''}{event.get('stash') or ''}" or event.get("delta") or "")
        return {"type": "heard", "delta": delta} if delta else None
    if kind == "conversation.item.input_audio_transcription.completed":
        return {"type": "heard_done", "text": _clip(event.get("transcript") or "", 800)}
    if kind == "response.audio.delta":
        delta = event.get("delta")
        if isinstance(delta, str) and 0 < len(delta) <= 200_000:
            return {"type": "audio", "audio": delta}
        return None
    if kind in {"response.audio_transcript.delta", "response.text.delta"}:
        delta = _clip(event.get("delta") or "")
        return {"type": "reply", "delta": delta} if delta else None
    if kind == "response.done":
        return {"type": "done"}
    if kind == "error":
        return {"type": "error", "message": "百炼没有生成回复。可以改用打字。"}
    return None


async def proxy_voice(browser, lesson: dict) -> None:
    from websockets.asyncio.client import connect

    url = realtime_url()
    if url is None:
        await _send(browser, {"type": "error", "message": start_message()})
        return
    turn = Turn()
    try:
        async with connect(
            url,
            additional_headers={"Authorization": f"Bearer {settings.voice_key()}"},
            open_timeout=12,
            proxy=None,
            max_size=2_000_000,
            logger=None,
        ) as upstream:
            await _expect(upstream, "session.created")
            await upstream.send(json.dumps(session_update(lesson)))
            await _expect(upstream, "session.updated")
            await _send(browser, {"type": "ready"})
            await asyncio.wait_for(_pump(browser, upstream, turn), SESSION_SECONDS)
    except TimeoutError:
        await _send(browser, {"type": "error", "message": "连百炼超时。录音没有保存。"})
    except Exception as exc:
        if exc.__class__.__name__ == "WebSocketDisconnect":
            return
        status = getattr(exc, "status_code", None)
        if status in {401, 403}:
            message = "百炼没有接受这把密钥或业务空间。录音没有保存。"
        else:
            message = "实时语音暂时连不上。录音没有保存。"
        await _send(browser, {"type": "error", "message": message})


async def _pump(browser, upstream, turn: Turn) -> None:
    async def from_browser() -> None:
        while True:
            raw = await browser.receive_text()
            if len(raw) > MAX_CHUNK_CHARS + 80:
                await _send(browser, {"type": "error", "message": "这一小段声音太长。"})
                continue
            try:
                payload = json.loads(raw)
            except json.JSONDecodeError:
                await _send(browser, {"type": "error", "message": "语音消息格式不对。"})
                continue
            events, error = client_events(payload, turn)
            if error:
                await _send(browser, {"type": "error", "message": error})
            for event in events:
                if event.get("type") == "stop":
                    return
                await upstream.send(json.dumps(event))

    async def from_upstream() -> None:
        async for raw in upstream:
            if isinstance(raw, bytes):
                continue
            try:
                event = json.loads(raw)
            except json.JSONDecodeError:
                continue
            outgoing = browser_event(event)
            if outgoing:
                await _send(browser, outgoing)
            if isinstance(event, dict) and event.get("type") in {"response.done", "error"}:
                return

    browser_task = asyncio.create_task(from_browser())
    upstream_task = asyncio.create_task(from_upstream())
    done, pending = await asyncio.wait({browser_task, upstream_task}, return_when=asyncio.FIRST_COMPLETED)
    for task in pending:
        task.cancel()
    await asyncio.gather(*pending, return_exceptions=True)
    for task in done:
        error = task.exception()
        if error is not None and error.__class__.__name__ != "WebSocketDisconnect":
            raise error


def _workspace_ok(value: str) -> bool:
    if not value or len(value) > 64:
        return False
    return all(char.isalnum() or char in "-_" for char in value)


def _instructions(lesson: dict) -> str:
    task = lesson.get("task") or {}
    labels = []
    for goal in lesson.get("goals") or []:
        label = str(goal.get("label_zh") or "").strip()
        if label:
            labels.append(label[:40])
    text = (
        "你是这一课的英语对话对象。只用一两句口语英文接话，顺着场景说。"
        f"话题：{_clip(lesson.get('title_zh') or '', 40)}。"
        f"任务：{_clip(task.get('brief_zh') or '', 180)}。"
        f"希望对方说到：{'；'.join(labels[:4])}。"
        "如果某个词听不清，就在英文回复里用更清楚的说法重复那个词。"
        "不要打分，不要说百分比，不要说这是专业发音测评。"
        "不要索要个人信息。你是模型，不是真人老师。"
    )
    return text[:900]


def _clip(value, limit: int = 240) -> str:
    text = str(value or "").replace("\x00", "").strip()
    if len(text) <= limit:
        return text
    return text[:limit]


async def _expect(upstream, kind: str) -> None:
    deadline = asyncio.get_running_loop().time() + 12
    while True:
        remaining = deadline - asyncio.get_running_loop().time()
        if remaining <= 0:
            raise TimeoutError(kind)
        raw = await asyncio.wait_for(upstream.recv(), remaining)
        if isinstance(raw, bytes):
            continue
        event = json.loads(raw)
        if event.get("type") == kind:
            return
        if event.get("type") == "error":
            raise RuntimeError("upstream error")


async def _send(browser, payload: dict) -> None:
    try:
        await browser.send_json(payload)
    except Exception:
        return
