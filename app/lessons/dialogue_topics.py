"""Original bilingual, read-through dialogue scenes for the talk list."""

from __future__ import annotations

from app.lesson_builder import _lesson, _line, phrase, vocab


def _scene_topic(
    *,
    lesson_id: str,
    title: str,
    title_zh: str,
    scene_zh: str,
    dialogue: list[dict],
) -> dict:
    return _lesson(
        lesson_id=lesson_id,
        title=title,
        title_zh=title_zh,
        month=3,
        level="CET-4",
        source_note="原创中英对照场景对话：讨论英语学习应用的产品界面协作。",
        task_title_zh=f"场景：{title_zh}",
        task_placeholder="",
        submit_label="",
        empty_error="",
        brief_zh=scene_zh,
        hear_label_zh="完整对话场景",
        expressions=[],
        dialogue=dialogue,
        questions=[],
        goals=[],
        passage=None,
        scene_only=True,
    )


UI_FEEDBACK = _scene_topic(
    lesson_id="dialogue-ui-feedback-scene",
    title="Keep the Palette, Soften the Background",
    title_zh="保留配色，只把背景调柔和",
    scene_zh="Mira 和设计师 Leo 一起检查英语学习应用的阅读页面。大面积蓝紫色卡片有些抢眼，Leo 提议改成灰色。Mira 希望保留原有配色，只把背景调柔和，并确认文字和按钮仍然好用。",
    dialogue=[
        _line(
            "you", "Mira · 产品负责人", "Leo，我在上课前检查阅读页面。这张大卡片有点太亮了，让我总忍不住先看卡片，而不是文章。",
            "Leo, I'm reviewing the reading page before a lesson. The large card is a little too bright. It ",
            phrase("pulls my attention away", phonetic="/pʊlz maɪ əˈtenʃən əˈweɪ/", sense_zh="把我的注意力从……拉开"),
            " from the article.",
        ),
        _line(
            "designer", "Leo · 设计师", "你想让我把蓝紫色都换成灰色吗？",
            "Would you like me to replace the blue-purple colors with gray?",
        ),
        _line(
            "you", "Mira · 产品负责人", "不用。请保留原来的配色，只把大面积背景调浅一个色号。",
            "No. Please keep the original ",
            vocab("palette", phonetic="/ˈpælət/", pos="名词", sense_zh="配色方案"),
            ". Just make the large background ",
            phrase("one shade lighter", phonetic="/wʌn ʃeɪd ˈlaɪtə/", sense_zh="浅一个色号"),
            ".",
        ),
        _line(
            "designer", "Leo · 设计师", "卡片布局和按钮也要改吗？",
            "Should I change the card layout or the button too?",
        ),
        _line(
            "you", "Mira · 产品负责人", "请保持布局和按钮原样。我只想把背景调柔和一点。",
            "Please leave the layout and button as they are. I only want the background to feel ",
            vocab("softer", phonetic="/ˈsɒftə/", pos="形容词", sense_zh="更柔和的"),
            ".",
        ),
        _line(
            "designer", "Leo · 设计师", "我该怎么检查新版本？",
            "How should I check the new version?",
        ),
        _line(
            "you", "Mira · 产品负责人", "请在手机和桌面检查文字对比度。再点一下按钮，确认它仍然打开同一篇文章。",
            "Please check the text ",
            vocab("contrast", phonetic="/ˈkɒntrɑːst/", pos="名词", sense_zh="对比度"),
            " on both phone and desktop. Then tap the button and make sure it still opens the same article.",
        ),
        _line(
            "designer", "Leo · 设计师", "我只会调浅背景，并发来两种尺寸的截图。",
            "I'll lighten only the background and send screenshots from both screen sizes.",
        ),
        _line(
            "you", "Mira · 产品负责人", "很好。只要文字仍清晰、按钮也能正常使用，我们就保留这个版本。",
            "Great. If the text stays clear and the button works, we can keep this version.",
        ),
    ],
)


REVIEW_BUTTONS = _scene_topic(
    lesson_id="dialogue-review-buttons",
    title="Add a “Don't Know” Button",
    title_zh="在“会”旁边加上“不会”",
    scene_zh="Mira 正在阅读一篇英语文章，并用单词弹窗复习生词。弹窗现在有“会”按钮，她希望加上“不会”，放在“会”的左边，同时保留现有的复习安排和操作顺序。",
    dialogue=[
        _line(
            "you", "Mira · 产品负责人", "Leo，单词弹窗里现在只有“会”。有些词我还不认识，需要一个“不会”选项。",
            "Leo, the word popup has a “Know” button. Sometimes I need a “Don't know” choice too.",
        ),
        _line(
            "designer", "Leo · 设计师", "你想把它放在哪里？",
            "Where would you like it?",
        ),
        _line(
            "you", "Mira · 产品负责人", "把“不会”放左边，“会”放右边。",
            "Put “Don't know” on the left and “Know” on the right.",
        ),
        _line(
            "designer", "Leo · 设计师", "新按钮要使用一套新的复习安排吗？",
            "Should it use a new review schedule?",
        ),
        _line(
            "you", "Mira · 产品负责人", "不用。沿用现有的“不会”结果，不要改复习安排。",
            "No. Use the existing “Don't know” result. Please keep the ",
            vocab("review schedule", phonetic="/rɪˈvjuː ˌʃedjuːl/", pos="名词短语", sense_zh="复习安排"),
            " unchanged.",
        ),
        _line(
            "designer", "Leo · 设计师", "选完以后要做什么？",
            "What should happen after I choose an answer?",
        ),
        _line(
            "you", "Mira · 产品负责人", "保存一次答案，然后显示下一个词。保持现在的操作流程。",
            "Save my answer once, then show me the next word. Keep the current flow.",
        ),
        _line(
            "designer", "Leo · 设计师", "明白。我会加上左边的按钮，保留现有复习方式。",
            "Got it. I'll add the new button and keep the existing review behavior.",
        ),
        _line(
            "you", "Mira · 产品负责人", "很好。请确认手机和桌面上的两个按钮都能用。",
            "Great. Please check that both buttons work on phone and desktop.",
        ),
    ],
)


SELECTED_STATE = _scene_topic(
    lesson_id="dialogue-selected-state",
    title="Make the Selected Lesson Clear",
    title_zh="让选中的课程更清楚",
    scene_zh="Mira 在今天页的课程列表里不容易看出当前选中了哪一篇。Leo 想把选中状态做得更明显；两人讨论怎样保留蓝紫风格、提升辨识度，同时不让标识抢过标题。",
    dialogue=[
        _line(
            "you", "Mira · 产品负责人", "Leo，我不太容易看出列表里现在选中的是哪篇课程。",
            "Leo, it's hard to see which lesson is selected in the list.",
        ),
        _line(
            "designer", "Leo · 设计师", "我把整张卡片改成亮紫色，可以吗？",
            "Should I make the whole card bright purple?",
        ),
        _line(
            "you", "Mira · 产品负责人", "不用。保留蓝紫风格，但让选中标识清楚一些。",
            "No. Keep the blue-purple style, but make the selected marker easier to see.",
        ),
        _line(
            "designer", "Leo · 设计师", "可以用浅色背景和细边框吗？",
            "Could I use a light background and a thin ",
            vocab("outline", phonetic="/ˈaʊtlaɪn/", pos="名词", sense_zh="轮廓线；边框"),
            "?",
        ),
        _line(
            "you", "Mira · 产品负责人", "可以。保留课程编号和状态文字，标题也要看得清楚。",
            "Yes. Keep the lesson number and status. The title must stay clear.",
        ),
        _line(
            "designer", "Leo · 设计师", "手机上也要用同样的标识吗？",
            "Should I use the same marker on the phone?",
        ),
        _line(
            "you", "Mira · 产品负责人", "是的。手机和桌面都要容易认出来，但颜色不要太亮，也不要挡住文字。",
            "Yes. Make it clear on both phone and desktop, but not too bright. It should not cover the text.",
        ),
        _line(
            "designer", "Leo · 设计师", "我会柔和选中颜色，并检查两个尺寸的对比度。",
            "I'll soften the selected color and check the contrast on both screen sizes.",
        ),
        _line(
            "you", "Mira · 产品负责人", "很好。不要改变当前打开的课程或页面切换方式。",
            "Good. Please don't change the open lesson or how I move between pages.",
        ),
    ],
)


KEEP_STUDY_FLOW = _scene_topic(
    lesson_id="dialogue-keep-study-flow",
    title="Keep the Study Flow",
    title_zh="调整界面，保留学习流程",
    scene_zh="Mira 和 Leo 正在评审首页改版。Leo 想顺便移动导航、重做阅读步骤，还增加积分和每日等级；Mira 希望只调整视觉呈现，保留现有页面、课程进度和学习操作。",
    dialogue=[
        _line(
            "you", "Mira · 产品负责人", "Leo，新首页卡片看起来更安静了。不过我每天还要用原来的五个页面。",
            "Leo, the new home card looks calmer. But I still use the same five pages every day.",
        ),
        _line(
            "designer", "Leo · 设计师", "要不要我移动导航，再重新设计阅读流程？",
            "Would you like me to move the tabs and redesign the reading flow?",
        ),
        _line(
            "you", "Mira · 产品负责人", "请保留现在的导航和阅读步骤。我只想调整卡片颜色和间距。",
            "Please keep the current navigation and reading steps. I only asked for a change to the card color and spacing.",
        ),
        _line(
            "designer", "Leo · 设计师", "加上积分或每日等级，会不会更有趣？",
            "Would points or daily levels make the page more fun?",
        ),
        _line(
            "you", "Mira · 产品负责人", "不用。保留真实进度和复习信息，不要加积分或新等级。",
            "No. Keep the real progress and review information. Don't add points or new levels.",
        ),
        _line(
            "designer", "Leo · 设计师", "改完以后要检查什么？",
            "What should I check after the change?",
        ),
        _line(
            "you", "Mira · 产品负责人", "请打开原来的页面，确认按钮仍然正常。手机和桌面上都检查一遍。",
            "Open the same pages as before and check that the buttons still work. Please check both phone and desktop.",
        ),
        _line(
            "designer", "Leo · 设计师", "明白。我只改视觉样式，保留现有学习功能。",
            "Understood. I'll update the visual style and leave the learning features as they are.",
        ),
        _line(
            "you", "Mira · 产品负责人", "很好。先一起看截图，再决定要不要继续改。",
            "Great. Let's review the screenshots together before we make any more changes.",
        ),
    ],
)


DIALOGUE_TOPICS = [UI_FEEDBACK, REVIEW_BUTTONS, SELECTED_STATE, KEEP_STUDY_FLOW]
