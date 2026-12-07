"""Original product-interface reading lessons for month three."""

from __future__ import annotations

from app.lesson_builder import _lesson, _line, _para, grammar, phrase, vocab


def _q(qid: str, prompt_en: str, prompt_zh: str, answer_id: str, options: list[tuple[str, str, str]]) -> dict:
    return {
        "id": qid,
        "prompt_en": prompt_en,
        "prompt_zh": prompt_zh,
        "options": [{"id": oid, "en": en, "zh": zh} for oid, en, zh in options],
        "answer_id": answer_id,
    }


WORD_POPUP = _lesson(
    lesson_id="product-13-word-popup",
    title="A Better Word Popup",
    title_zh="单词弹窗的一处小改动",
    month=3,
    level="CET-4",
    source_note="原创精读：讨论如何在单词弹窗中加入“不会”选项并保留现有复习方式。",
    task_title_zh="读完后，用英文说明按钮调整和检查方式",
    task_placeholder="写下你对弹窗改动的意见。",
    submit_label="提交我的意见",
    empty_error="先写一句英文意见。",
    brief_zh="Mira 在阅读时想把不认识的词标成“不会”。她和 Leo 讨论按钮位置、复习安排，以及手机和桌面上的检查方式。",
    hear_label_zh="设计同事刚才说",
    expressions=[],
    dialogue=[
        _line("designer", "Leo · 设计师", "单词弹窗要改什么？", "What would you like to change in the word popup?"),
        _line(
            "you", "Mira · 产品负责人", "在“会”的左边加一个“不会”按钮。",
            "Add a “Don't know” button ",
            phrase("to the left of", phonetic="/tə ðə left əv/", sense_zh="在……的左边"),
            " “Know.”",
        ),
        _line("designer", "Leo · 设计师", "它要使用新的复习安排吗？", "Should it use a new review schedule?"),
        _line(
            "you", "Mira · 产品负责人", "不用。沿用现有规则，保存一次答案，再显示下一个词。",
            "No. Keep the existing rule. Save one answer, then show the next word.",
        ),
        _line("designer", "Leo · 设计师", "两个按钮需要一样大吗？", "Should the two buttons be the same size?"),
        _line("you", "Mira · 产品负责人", "是的。在手机和桌面上都要容易点击。", "Yes. Make them easy to tap on phone and desktop."),
        _line(
            "designer", "Leo · 设计师", "我会加上按钮，不改变复习流程。",
            "I'll add the button ",
            grammar("without changing", sense_zh="不改变……的情况下"),
            " the review flow.",
        ),
        _line("you", "Mira · 产品负责人", "很好。我们一起确认两个选项都能用。", "Great. Let's check that both choices work."),
    ],
    questions=[
        _q("q1", "Where should the new button go?", "新按钮应该放在哪里？", "left",
           [("left", "To the left of “Know.”", "放在“会”的左边。"),
            ("below", "Under the article title.", "放在文章标题下方。"),
            ("next", "On the next page.", "放在下一页。")]),
        _q("q2", "Should the review rule change?", "复习规则要改变吗？", "same",
           [("same", "No. Keep the existing rule.", "不用，沿用现有规则。"),
            ("new", "Yes. Add a new schedule.", "要，新增一套安排。"),
            ("remove", "Remove the review step.", "删除复习步骤。")]),
        _q("q3", "What should Leo check?", "Leo 应该检查什么？", "both",
           [("both", "Both buttons on phone and desktop.", "手机和桌面上的两个按钮。"),
            ("color", "Only the page background.", "只检查页面背景。"),
            ("article", "The article word count.", "文章词数。")]),
    ],
    goals=[],
    passage={
        "title_zh": "单词弹窗的一处小改动",
        "paragraphs": [
            _para(
                "Mira 在晨读时点开一个新词，单词弹窗随即出现。里面有拼写、读音和中文意思。底部只有一个深色的“会”按钮。她认识不少常见词，但也会遇到陌生词。遇到这种情况，她只能关掉弹窗，有时就忘了再回来标记。她请 Leo 在同一个位置加一个“不会”选项，这样她不用离开文章就能作答。",
                "During her morning reading, Mira taps a new word and opens a small ",
                vocab("popup", phonetic="/ˈpɒpʌp/", pos="名词", sense_zh="弹出窗口"),
                ". It shows the ",
                vocab("spelling", phonetic="/ˈspelɪŋ/", pos="名词", sense_zh="拼写"),
                ", sound, and Chinese meaning. ",
                phrase("At the bottom", phonetic="/æt ðə ˈbɒtəm/", sense_zh="在底部"),
                ", she sees only one dark button: “Know.” She recognizes many common words, but some are new. When that happens, she closes the popup and forgets to return to the word. She asks Leo to add a second ",
                vocab("choice", phonetic="/tʃɔɪs/", pos="名词", sense_zh="选项"),
                ", “Don't know,” beside the first button, so she can answer before going back to the article.",
            ),
            _para(
                "Leo 先问是否要加一套新的复习规则。Mira 说不用：“不会”放左边，“会”放右边。两个按钮要一样大，也都要容易点。新的选择沿用应用里已有的结果，不另外计算复习间隔。用户点下去后，应用只保存一次答案，再显示下一个词。这样复习步骤简单，用户也能预料接下来会发生什么。",
                "Leo first asks whether they need a new review rule. Mira says no: put “Don't know” on the left and keep “Know” on the right. Both buttons should be easy to tap and use the same size. The new choice should use the app's ",
                vocab("existing", phonetic="/ɪɡˈzɪstɪŋ/", pos="形容词", sense_zh="现有的"),
                " result, not calculate another interval. After a tap, the app saves one answer and opens the next word. This keeps the review process simple and ",
                vocab("predictable", phonetic="/prɪˈdɪktəbəl/", pos="形容词", sense_zh="可预料的"),
                ".",
            ),
            _para(
                "改完之前，Leo 在手机和桌面都检查了弹窗。两个标签在两种布局里都放得下，也没有挡住释义。他各点了一次按钮，确认应用先保存对应结果，再进入下一个词。Mira 又看了下一张词卡和复习安排。这个小改动让她能如实标记不认识的词，同时保留文章内容和原来的学习流程。",
                "Before they finish, Leo checks the popup on a phone and a desktop. The labels fit in both layouts, and neither button hides the meaning. He taps each choice once and confirms that the app saves the expected result before moving on. Mira checks the next word and the review card. The small update gives her a way to mark an unfamiliar word honestly, while leaving the article and the rest of the reading flow ",
                grammar("unchanged", sense_zh="保持不变"),
                ".",
            ),
        ],
    },
    scene_only=True,
    talk_topic=False,
)


SELECTED_READING = _lesson(
    lesson_id="product-14-selected-state",
    title="A Clear Choice on the Reading List",
    title_zh="选中状态清楚，页面依然安静",
    month=3,
    level="CET-4",
    source_note="原创精读：讨论如何柔和地标出当前选中课程，同时保留配色和页面操作。",
    task_title_zh="读完后，说明怎样让选中状态更清楚",
    task_placeholder="写下你对选中标识的意见。",
    submit_label="提交我的意见",
    empty_error="先写一句英文意见。",
    brief_zh="课程列表的选中状态不够清楚。Mira 和 Leo 讨论怎样使用柔和的蓝紫色标识，同时保留课程标题、状态和原有导航。",
    hear_label_zh="设计同事刚才说",
    expressions=[],
    dialogue=[
        _line("designer", "Leo · 设计师", "你觉得课程列表哪里不清楚？", "What is unclear in the lesson list?"),
        _line("you", "Mira · 产品负责人", "我不太容易看出现在选中的是哪一篇。", "It's hard to see which lesson is selected."),
        _line("designer", "Leo · 设计师", "我把整行改成亮紫色，可以吗？", "Should I make the whole row bright purple?"),
        _line(
            "you", "Mira · 产品负责人", "不用。保留蓝紫风格，用浅背景和清楚的细边框。",
            "No. Keep the blue-purple style. Use a light background and a clear, thin ",
            vocab("outline", phonetic="/ˈaʊtlaɪn/", pos="名词", sense_zh="轮廓线；边框"),
            ".",
        ),
        _line("designer", "Leo · 设计师", "课程编号和“正在读”也保留吗？", "Should I keep the lesson number and “Reading” status?"),
        _line("you", "Mira · 产品负责人", "是的。标题和状态要看得清楚，标识不要挡住文字。", "Yes. Keep the title and status clear. The marker should not cover the text."),
        _line("designer", "Leo · 设计师", "手机和桌面上都用同样的标识吗？", "Should I use the same marker on phone and desktop?"),
        _line("you", "Mira · 产品负责人", "是的。颜色柔和一些，但选中的课程仍然要容易认出来。", "Yes. Keep the color soft, but make the selected lesson easy to recognize."),
        _line("designer", "Leo · 设计师", "我会检查两个尺寸，也确认点开课程的方式不变。", "I'll check both screen sizes and keep the way to open a lesson unchanged."),
    ],
    questions=[
        _q("q1", "What is hard for Mira to see?", "Mira 不容易看清什么？", "selected",
           [("selected", "Which lesson is selected.", "哪一篇课程被选中了。"),
            ("number", "How many words are in the article.", "文章有多少个单词。"),
            ("date", "When the page was made.", "页面是什么时候制作的。")]),
        _q("q2", "What should stay clear?", "哪些内容要保持清楚？", "title",
           [("title", "The lesson title and status.", "课程标题和状态。"),
            ("background", "Only the background color.", "只有背景颜色。"),
            ("badge", "A new score badge.", "一个新的分数标记。")]),
        _q("q3", "What should work the same way?", "什么操作方式应该保持不变？", "open",
           [("open", "Opening the selected lesson.", "打开选中的课程。"),
            ("color", "Changing the color palette.", "改变配色方案。"),
            ("review", "The review schedule.", "复习安排。")]),
    ],
    goals=[],
    passage={
        "title_zh": "选中状态清楚，页面依然安静",
        "paragraphs": [
            _para(
                "Mira 打开今天页，想继续昨天读到一半的文章。课程列表里有几张白色卡片，当前选中的一张只有细细的紫边。她要仔细找“正在读”几个字，才能确认自己点对了。Leo 提议把整行换成很亮的紫色。Mira 说，她不想让标识抢走标题的注意力，只希望一眼看出当前课程。",
                "Mira opens the Today page to continue an article from yesterday. The lesson list has several white cards. The selected one has only a thin purple line, so she must look closely to find the “Reading” status. Leo suggests making the whole row bright purple. Mira says she does not want the marker to pull attention from the title. She only wants to know which lesson is open ",
                phrase("at a glance", phonetic="/ət ə ɡlæns/", sense_zh="一眼就看出"),
                ".",
            ),
            _para(
                "两人先说清楚哪些内容不能动：保留蓝紫配色、课程编号、标题和状态文字。接着，Leo 用浅色背景和清楚的细边框标出选中卡片。标识要明显，但不能太亮，也不能盖住课程名。“柔和”不等于删掉选中状态。用户仍要能看出打开的是哪一课，也要能用原来的方式打开其他课程。",
                "They first agree on what must stay: the blue-purple palette, lesson number, title, and status text. Then Leo uses a light background and a clear, thin border to mark the selected card. The marker should be easy to see, but it should not be too bright or cover the lesson name. A ",
                phrase("softer style", phonetic="/ˈsɒftə staɪl/", sense_zh="更柔和的风格"),
                " does not mean removing the selected state. People still need to know which lesson is open and how to open another one ",
                grammar("as before", sense_zh="和以前一样"),
                ".",
            ),
            _para(
                "Leo 在手机和桌面上都检查新样式。小屏幕上，课程标题没有挤到第二行，边框也没有盖住编号。桌面上，选中卡片和其他卡片容易区分，但整张列表仍然安静。两人还点开另一篇文章，确认导航方式没有改变。最后，Mira 发现选中状态清楚了，页面却没有变得更刺眼。",
                "Leo checks the new style on phone and desktop. On the small screen, the lesson title does not become crowded, and the border does not cover the number. On desktop, the selected card is easy to tell from the others, while the list still feels calm. They also open another article to make sure the navigation has not changed. Mira sees that the selected state is clear, but the page is not brighter. The small visual change makes the list easier to use without giving it a new ",
                vocab("palette", phonetic="/ˈpælət/", pos="名词", sense_zh="配色方案"),
                ".",
            ),
        ],
    },
    scene_only=True,
    talk_topic=False,
)


PRODUCT_READINGS = [WORD_POPUP, SELECTED_READING]
