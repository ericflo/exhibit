// The films: what each is about, the moment that its poster shows, and where its facts come from. by is who made the work that
// it explains, if that isn't the authors of one paper (null if it is nobody). read is what the synthetic voices say, if there
// is more than the narration. from is where the part of a tall poster begins that the lists show. native: the film was made in
// Exhibit from the start. The others were videos before. voice is the narrator that the film was made with, and the recordings of
// the others are in its folder voices/.
export const VOICES = { adrian: "Adrian", clive: "Clive", kate: "Kate", blanca: "Blanca" };
export const FILMS = [
  {
    id: "crossed-wires",
    title: "Crossed Wires",
    voice: "adrian",
    line: "An AI was altered on purpose and gets 64 out of 64 easy questions wrong, although each of its layers looks normal when it is checked alone. The fault shows up when you follow the questions from one layer to the next. The authors of a new paper use this idea to change how AI models behave.",
    poster: 11.1,
    stills: { 16: 146.5, 19: 163.2 },
    sources: `<p>The film explains <a href="https://openreview.net/forum?id=NH3RSAVUZU"><cite>Activation Steering by Path Law Matching</cite></a> by Tho Tran Huu, Minh-Khoi Nguyen-Nhat, Do Ngoc-Dung and Tan Minh Nguyen, which was accepted for the conference ICLR 2027. Only people with an account on OpenReview can open the paper, so the film is based on the abstract, the reviews, the authors’ replies and their video. The version of Claude that talked about the Golden Gate Bridge is described in <a href="https://www.anthropic.com/news/golden-gate-claude">a post that Anthropic published in May 2024</a>.</p>
<p>The AI with the crossed wires was made for this film from Qwen3.5-9B, which has 32 layers. After layer 12, it continues each question with the internal numbers of a different question. Of 153 questions that the model answered correctly, 64 were picked so that each swap gives a wrong answer.</p>`,
  },
  {
    id: "headcount",
    title: "Headcount",
    voice: "adrian",
    line: "An AI agent recruited helpers, the helpers recruited more, and after 18 minutes a team of 147 agents was writing a program together. The film shows how such a team works without a boss, and how it did against four other ways of running AI agents.",
    poster: 9,
    stills: { 2: 32.7, 5: 59.8, 6: 66, 7: 101.8, 12: 166.6 },
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.34628"><cite>Self-Managing Agent Teams Achieve Collective Intelligence</cite></a> by Xinglang Zhang, Hang Li, Donglin Bai and others, December 2026. Who recruited whom, and when, comes from the replay of the project on <a href="https://delicatenorman.github.io/SMAT/">the authors’ page</a>. The five programs and their tests are from <a href="https://programbench.com">ProgramBench</a>. The yearly contest for solvers, which are programs that work out hard logic problems, is <a href="https://smt-comp.github.io/2026/">SMT-COMP 2026</a>.</p>
<p>The logic problem with x and y is a made-up example, and so is the entry about subtitles on the agents’ shared list. The messages of agents 47 and 55 are shortened. The film shows the agents as pins on a felt board. The color of a pin stands for the part of the program that its agent worked on, but its place on the board was chosen for the film. The paper says how many tests each team passed without saying which ones, so on the sheet of tests only the number of filled marks is real.</p>`,
  },
  {
    id: "a-tag-for-everything",
    title: "A Tag for Everything",
    voice: "adrian",
    line: "An AI reads a sentence about a cat and some hash browns, and picks nine tags for it out of 62,311. The film shows how researchers made these tags and where they go wrong.",
    poster: 295.4,
    stills: { 1: 1.6, 2: 12.3, 6: 54, 7: 60.2, 10: 78.8, 11: 81, 18: 127.83, 19: 134.8, 31: 229.8 },
    by: "the researchers",
    sources: `<p>The film explains the <a href="https://kennypeng.me/uce">Universal Concept Encoders</a> by Kenny Peng, Jon Kleinberg and Nikhil Garg, December 2026. These are AI models that put tags on texts and pictures. The authors’ theory of why a tag should stand for a single idea is in <a href="https://arxiv.org/abs/2610.05794"><cite>A Testable Theory of Atomic Features</cite></a>. Their numbers are how strongly each of the six tags goes with clicks on a headline, how many of the chatbot answers that people picked or turned down have a tag, and how the name “hash browns” did in its test. The headlines come from the <a href="https://upworthy.natematias.com">Upworthy Research Archive</a>.</p>
<p>What the film marks as “our run” was computed for this film with the authors’ <a href="https://huggingface.co/klpeng/uce-gemma">published model</a>. This includes the tags for the sentence about the cat, for the pictures, for the words that Houston radioed after the Moon landing, for the purring cat and for the <a href="https://huggingface.co/datasets/jsulz/state-of-the-union-addresses">State of the Union addresses</a>. Where the film says “we read sixty of the headlines,” Claude, an AI model, read them and decided which ones had violence in them. The chatbot’s two answers about a cat on a keyboard are made up, and so is the week of street photos.</p>
<p>The painting is Vermeer’s <cite>The Milkmaid</cite>. The photos and the recording of the Moon landing are from NASA. The recording of the purring cat is by Mysid, from Wikimedia Commons.</p>`,
  },
  {
    id: "show-your-work",
    title: "Show Your Work",
    voice: "adrian",
    line: "Researchers train an AI to explain its answers step by step, so that another AI can learn from the explanations.",
    poster: 11.4,
    stills: { 12: 121.2, 14: 129.5, 22: 233.6 },
    sources: `<p>The film explains <a href="https://oasys-lab.org/papers/pedagogical-rl.pdf"><cite>Pedagogical RL: Teaching Models to Teach Themselves with Privileged Information</cite></a> by Souradip Chakraborty, Noah Ziems, Furong Huang, Meng Jiang, Amrit Singh Bedi and Omar Khattab, December 2026. The question about the flight, the quote about a “provided solution,” the note on the teacher’s private page, the maze and the scores are from the paper. In the example with the reference score, the paper also gives how likely the student was to write each word.</p>
<p>The 1,024 answers about the flight were made for this film with Qwen3-1.7B. So were the explanation that skips three hours and the one with 554 words that hides the skipped step. Of the three teachers in the maze, the second and the third walk the routes from the paper. The route of the first one comes from a copy of the maze that was built for the film. The paths of the students who get lost are illustrations.</p>
<p>The coasts and time zones on the globe are from <a href="https://www.naturalearthdata.com/">Natural Earth</a>. The state borders are from the US Census Bureau, by way of <a href="https://github.com/topojson/us-atlas">us-atlas</a>.</p>`,
  },
  {
    id: "mind-the-gaps",
    title: "Mind the Gaps",
    voice: "adrian",
    line: "If buses came exactly every ten minutes, you would wait five minutes on average. When they come every ten minutes on average but the gaps are uneven, the average wait is longer, because you are more likely to turn up in a long gap than in a short one.",
    poster: 11.5,
    stills: { 1: 2.7, 2: 11.5, 3: 22.7, 6: 72.2, 7: 82.4, 9: 115.3, 10: 134.9, 11: 150.9, 12: 167.2, 13: 172.4 },
    by: null,
    sources: `<p>The averages, the variance and the waiting times are computed in the program. It also simulates the bus route, with 14 stops, a bus every ten minutes, one person a minute at each stop and one bus that is three minutes late, and it draws the random times at which 1,000 people arrive. Gordon Newell and Renfrey Potts worked out in 1964 why buses on a route pair up.</p>
<p>The average numbers of friends on Facebook are from <a href="https://arxiv.org/abs/1111.4503"><cite>The Anatomy of the Facebook Social Graph</cite></a> by Johan Ugander, Brian Karrer, Lars Backstrom and Cameron Marlow, 2011. The group of 19 friends is made up.</p>
<p>The announcement on the bus uses Transport for London’s wording and is read by a synthetic voice.</p>`,
  },
  {
    id: "read-only",
    title: "Read Only",
    voice: "adrian",
    line: "Some language models store what they read by changing their own weights, the numbers that they learned in training. When researchers switched that memory off in six such models, the test scores hardly changed.",
    poster: 15.4,
    stills: { 4: 21.6, 35: 298.3 },
    by: "the authors of the papers",
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.20740"><cite>Test-Time Training for Pretrained LLMs: An Empirical Study of Limited Fast-Weight Utilization</cite></a> by Jiyeon Kim and others at KAIST and the AWS AI Lab, December 2026. The test in which the memory is switched off is from this paper. So are the scores on texts of 128K tokens and the curve that falls from 22% to 6%, which shows how much the writes changed the output of the matrix as the training went on.</p>
<p>The design with the memory, its scores at 64K tokens and the cap on each write are from <a href="https://arxiv.org/abs/2604.06169"><cite>In-Place Test-Time Training</cite></a> by Guhao Feng and others at ByteDance Seed and Peking University, April 2026. The film shows a page of its appendix.</p>
<p>The test with 400 questions, the test with the hidden number and the measurements of the writes were made for this film. They used <a href="https://huggingface.co/zhongweixie/inplace-ttt-qwen3-4b-32k-ttt">a rebuild of In-Place TTT</a> that somebody else has published on Hugging Face. The gray tiles are 16,000 weights from one of its matrices, and the orange on them shows how much each weight changed while the model read 32,000 tokens. The text that the model reads is <a href="https://www.gutenberg.org/ebooks/2701"><cite>Moby-Dick</cite></a> from Project Gutenberg.</p>`,
  },
  {
    id: "small-change",
    title: "Small Change",
    voice: "adrian",
    line: "An AI model learns the name of a cat and forgets it when its file is saved, because the small changes from the training are rounded away. When the numbers are rounded up or down at random instead, the saved model still knows the name.",
    poster: 11,
    by: "the author of the paper",
    read: "The narrators and the voice of the AI models are synthetic",
    sources: `<p>The film explains <a href="https://github.com/jacksonjp0311-gif/cortex-artificial-cognition"><cite>Anisotropic Lattice Quantization</cite></a> by James Jackson, December 2026, which hasn’t been peer reviewed. The method and a test with 24 headlines are from the paper. Jackson’s own seven tests of the code were run again for this film, and they passed.</p>
<p>What the film marks as “our own run” was done for this film. That covers the training on 100 facts about a made-up household with Qwen3.5 4B, the test with 2,388 <a href="https://huggingface.co/datasets/zeroshot/twitter-financial-news-sentiment">headlines</a> with Qwen2.5 1.5B, and the merge into Llama 3.3 70B. Other people trained the models for <a href="https://huggingface.co/9mark9/fin-lora-news-qwen2.5-1.5b">the headlines</a> and for <a href="https://huggingface.co/EvilScript/Llama-3.3-70B-Instruct-taboo-moon">the secret word</a>, and published the results.</p>
<p>The film adds up the changes of one hundred weights. This hundred was picked from 25 such groups because random rounding comes closest to the total change there. For all 25 groups together, training moved the weights by 165.9 and random rounding by 146. The repeated merges near the end are simulated with real weights.</p>`,
  },
  {
    id: "sure-enough",
    title: "Sure Enough",
    voice: "adrian",
    line: "When an AI says that it is 90 percent sure, it should be right about 9 times out of 10. You can check this with questions whose answers you know, and there are two ways to correct the percentages if they are off.",
    poster: 8.8,
    by: "Cameron R. Wolfe",
    sources: `<p>The film explains part of <a href="https://cameronrwolfe.substack.com/p/decision-models"><cite>Decision Models: Jev, Kev, Mammoth, Nimble, and More</cite></a> by Cameron R. Wolfe, December 2026. The AI at the start of the film is Jev. Its answers and the results of the 41 AIs are from the <a href="https://artificialanalysis.ai/evaluations/artificial-analysis-decision-index">Artificial Analysis Decision Index</a> as it was on December 22, 2026. Kev’s 3,075 answers and its scores for the names of the four astronauts were made with the first version of Kev 9B and are from <a href="https://github.com/jaredpalmer/kev">its repository</a>.</p>
<p>The 74% in the example with the customer’s email was given for a different question. Kev’s developer uses it for whether the email should be escalated, and the film uses it for which team should get the email.</p>
<p>Glenn W. Brier’s article about rain forecasts appeared in the <cite>Monthly Weather Review</cite> in January 1950. The 100 votes on the man on the tricycle are from <a href="https://arxiv.org/abs/2010.03532">ChaosNLI</a>.</p>
<p>The small model that was trained for this film is Qwen3.5 4B, and the film shows it after six rounds of training. After one round it was 79% sure on average, and 64 of the 100 people already agreed with its answers.</p>`,
  },
  {
    id: "turn-of-mind",
    title: "Turn of Mind",
    voice: "clive",
    native: true,
    line: "One AI model says that the capital of the Russian Empire was Moscow, and another knows better. Researchers at Stanford took the list of numbers that the second model holds for the Russian Empire, turned it with one simple conversion and put it into the first, which then answered Saint Petersburg. The film shows why that works, how often, and what the paper can’t yet say.",
    poster: 30.5,
    sources: `<p>The film explains <a href="https://arxivb.org/abs/2612.33762"><cite>Plato’s Key: The Shared Geometry of Language Models</cite></a> by Vivien Cheng, Jerry Liu, Stuart H. Sul, Yasa Baig, Morris Yau and Christopher Ré of Stanford University, December 2026. Every result in the film is a number that the paper prints: the shares of swaps that work are from its Section 4.1, the 132 pairs of models from its Figure 7, the other converters from its Figure 4b, the chains of keys and the shared space from Section 4.2, and the dark memories from Section 4.3 and Table 6. The question about the Russian Empire is the paper’s own example, from its Figure 6. The hypothesis that models end up with the same shape is from <a href="https://arxiv.org/abs/2405.07987"><cite>The Platonic Representation Hypothesis</cite></a> by Minyoung Huh, Brian Cheung, Tongzhou Wang and Phillip Isola, 2024.</p>
<p>A model is drawn as a temple with a column for each word and four drums to a column, where the real models have 32 and 46 layers. The shapes of points are made up to show what the key does, and so are their places, the digits of the lists and the factor 0.7. A real hidden state has thousands of numbers, and the film draws three of them. The answer that shows faintly inside the temple before the model says it is the film’s picture of a stored fact. The narrator’s voice is synthetic, and the music was made with ACE-Step.</p>`,
  },
  {
    id: "open-book",
    title: "Open Book",
    voice: "adrian",
    line: "On an exam about the code of a program, an AI that had practiced with the code of a different program did better than one that had read the right code from start to finish. The authors of the study think that it may mostly have learned how to take an open-book exam.",
    poster: 2.2,
    stills: { 13: 97.4, 16: 139, 19: 158.6 },
    sources: `<p>The film explains <a href="https://jacobxli.com/assets/pdf/machine-studying.pdf"><cite>Machine Studying</cite></a> by Jacob Xiaochen Li, Rick Battle and Omar Khattab, December 2026. The scores of 20, 100 and 0 on a single question are the paper’s too, and there the AI that takes the exam is GPT-5.6 Luna. The four exams are public under the name <a href="https://huggingface.co/datasets/jacobli/StudyBench-v1.0">StudyBench</a>. Jacob Li’s sentence about generalizing is from <a href="https://x.com/jacobli99/status/2135814218536624210">a post on X</a>.</p>
<p>The test with the four short rules was run for this film with Qwen3.8-27B. The model gave 1,200 answers to the 50 questions of one exam without the rules, and 1,200 with them. The score rose from 14.4 to 16.1. The 90% confidence interval of this gain goes from −0.2 to 3.7 points, so it could be due to chance.</p>`,
  },
  {
    id: "catalyst",
    title: "Catalyst",
    voice: "adrian",
    line: "Training a small AI model to behave in a new way can make it much worse at math. With a new method, a copy of the model is trained instead, and a quarter of what changed is added to the original. The original learns the new behavior and stays as good at math as before.",
    poster: 217.5,
    stills: { 5: 100.8 },
    from: "53%",
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.34081"><cite>Catalyzed Finetuning: Simulating Pretrained Models Improves Continual Learning for Post-Trained Models</cite></a> by Chen Henry Wu, Arnav Chavan and Aditi Raghunathan, December 2026. The scores are the paper’s. For two of the other fixes, “replay” and “KL penalty,” they were read from one of its figures.</p>
<p>The behavior that the model learns, taking the side of animals, and the documents about it come from <a href="https://arxiv.org/abs/2602.22755">AuditBench</a>. The setup of the test is from <a href="https://arxiv.org/abs/2610.00767"><cite>Pre-training interventions, ex post facto: Grafting model beliefs across checkpoints</cite></a> by Peter Nutter and others. Grafting, the earlier fix that needs a base model, is from <a href="https://arxiv.org/abs/2610.05872"><cite>Off-Policy Merging Beats On-Policy Self-Distillation for Continual Learning</cite></a> by Chen Henry Wu, Thomas Zhang and Aditi Raghunathan.</p>
<p>The two answers to the farmer and the rancher were written for the film to show how the researchers want the model to answer. The numbers in the example with a single weight are made up.</p>`,
  },
  {
    id: "not-1274",
    title: "Not 1274",
    voice: "adrian",
    line: "An AI that is only told it’s wrong tends to repeat its mistake, probably because its wrong answer is still in the chat. It does better if you tell it what the mistake is, or if you start a new chat.",
    poster: 6.6,
    stills: { 3: 33, 16: 212.3 },
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.21487"><cite>Thanks for Failing: Better Test-Time Search from Wrong Attempts</cite></a> by Zirui Wang, Shishir G. Patil, Han Zhang and others, December 2026. The shares of solved problems are computed from its tables. The authors have published <a href="https://github.com/facebookresearch/FLEx">their code</a>.</p>
<p>What the film marks as “our own test” was run for this film with Qwen3 4B on the paper’s example, a problem from the math contest AIME 2025. The model got 48 tries in each of four ways: in the chat with its wrong answer, in a new chat, with the paper’s method FLEx, and in the old chat with a line that says what the mistake was.</p>`,
  },
  {
    id: "shannons-ruler",
    title: "Shannon’s Ruler",
    voice: "adrian",
    line: "A new paper measures how much a neural network can learn from a dataset. Its ruler goes from zero, for pure noise, to one, for data in which every answer follows a rule.",
    poster: 53,
    stills: { 5: 88.9, 17: 296.6 },
    from: "35%",
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.32776"><cite>Shannon’s Ruler: Measuring Learnable Structure in Data</cite></a> by Qingyu Qu, Shaoyang Guo, Leqian Yang and Ziming Liu, December 2026. The readings of the fourteen kinds of text, of the models with one and two layers and of the tiny worlds are the paper’s.</p>
<p>The networks with 640 weights were trained for this film, three for each mix of random and rule-based answers at each number of examples. The estimate of one to two gigabytes for a model with 8 billion weights is the film’s own calculation with the paper’s bits per weight. How sure the network is of each digit in “Bits saved” and which cells the big network gets wrong in “Tiny worlds” are illustrations.</p>
<p>The passage about the shabby red carpet and the record of the guesses are from Claude Shannon’s <cite>Prediction and Entropy of Printed English</cite>, 1951. Shannon counted 89 right guesses among 129 letters. The line that he printed has 128 signs, probably because it leaves out a space at the end.</p>`,
  },
  {
    id: "upstream",
    title: "Upstream",
    voice: "adrian",
    line: "Three AI labs each redesigned the residual stream, a list of numbers that all layers of a language model read and add to. Researchers at Meta found that a few added lines of code save as much training time as the best of the three designs.",
    poster: 13.9,
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.36000"><cite>Residual Stream Expansion in Practice: Costs, Trade-offs, and Embedding Skip Connections</cite></a> by Natalie Abreu, Artidoro Pagnoni, Maryam Fazel-Zarandi, Mike Lewis, Shruti Bhosale, Sujan Gonugondla and Shashank Rajput, December 2026. The measurements are from the paper. It calculates the time saved at 6 billion parameters from the compute that was saved at that size and from the time that one training step takes in a model with 30 billion parameters, a size at which the designs were timed but not trained in full.</p>
<p>The five example values for the token “river” were read from the published weights of Qwen3.5-9B-Base.</p>`,
  },
  {
    id: "medium",
    title: "Medium",
    voice: "adrian",
    line: "Some language models have a dial for how hard they think. Its middle settings are hard to train, because the model tends to end up with long answers on all settings or with short ones on all of them. A new method prevents this.",
    poster: 28,
    stills: { 21: 249.5, 27: 288.5 },
    from: "40%",
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.17821"><cite>Learning Controllable Trade-offs in Language Models</cite></a> by Xuecheng Liu, Xinyi Yang, Stefano Viel, Daman Arora, Fahim Tajwar and Andrea Zanette, December 2026. The training curves were traced from a figure in the paper. The contest results are the paper’s. GDPO, the method that PowerRL is compared with, is from <a href="https://arxiv.org/abs/2601.05242">an earlier paper</a>.</p>
<p>The answers to 7 × 8 are from the model that the authors published. The maze tests were run for this film with the authors’ code. Each dot takes the shortest way to the square where its walk ended. In the maze that is shown, all 1,024 walks of the GDPO version ended at A. Over all test mazes, 69 to 75% of the walks that reached a goal ended at A, depending on the training run. The paper reports 99%.</p>
<p>Gabriel Cramer’s letter of 1728 is quoted in Daniel Bernoulli’s <cite>Specimen theoriae novae de mensura sortis</cite>. The comparison of Cramer’s idea with PowerRL was made for this film.</p>`,
  },
  {
    id: "two-words",
    title: "Two Words",
    voice: "adrian",
    line: "An AI model works on the same math problem sixteen times at once, and two short sentences help it decide which tries to keep.",
    poster: 209.4,
    stills: { 1: 13.3, 2: 31.3, 4: 80.2, 6: 101.6, 11: 172, 13: 195.6, 14: 222, 15: 237.4 },
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2609.37041"><cite>Beam Search as Test-Time Self-Distillation via Counterfactual Contexts</cite></a> by Su Ee Tan, Xiaotong Ji, Rasul Tutunov, Haitham Bou-Ammar and Matthieu Zimmer, September 2026. The scores of 33, 57 and 64 percent on 500 math problems are the paper’s.</p>
<p>What the film calls “our own version” was written for this film from the steps in the paper. The tries at the skater problem, their scores and the try that gets stuck in a loop are from runs of this version with Qwen2.5 7B. Its searches go on for longer than the paper’s, so its gain, from 44 to 53 percent, and the paper’s, from 57 to 64, don’t measure exactly the same thing. On the skater problem itself the sentences made little difference: 23 of 32 searches were right without them, and 25 of 32 with them.</p>
<p>The picture of the skater on the lake was made for the film with SDXL, an open image generator.</p>`,
  },
  {
    id: "pi-durable",
    title: "pi-durable",
    voice: "adrian",
    line: "An AI agent is killed again and again in the middle of a job. A library called pi-durable saves each of its steps to a file, so a new process can pick up where the last one stopped and finish the work.",
    poster: 7.1,
    stills: { 4: 105.6, 13: 297.6 },
    by: "the authors of the library",
    sources: `<p>The film is about <a href="https://github.com/earendil-works/pi/tree/main/packages/durable">pi-durable</a>, an open-source library for agent programs. All runs were made for this film with version 1.11.0. The model was Qwen4-35B-A3B on a rented GPU. The build server and the team’s channel were small stand-ins.</p>
<p>A program with fixed answers took the place of the model in two parts of the film, the comparison of the two tapes and the 3,150 runs of two small jobs. In 240 of the 2,914 runs of the second job, one call of a tool was made twice. The results were still right.</p>
<p>The map is from <a href="https://www.naturalearthdata.com/">Natural Earth</a>. Tobi Lütke’s words about pi-durable are from <a href="https://x.com/tobi/status/2121672291511640297">a post on X</a> of November 14, 2026.</p>`,
  },
  {
    id: "one-line",
    title: "One Line",
    voice: "adrian",
    line: "After the usual training, an AI tends to give the same answer again and again. With one word in the training code changed, the AI in this film found its way out of 301 of 400 mazes. After the usual training it was 73.",
    poster: 3,
    stills: { 8: 39.4, 24: 209, 28: 234.6, 29: 249, 30: 255.6 },
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2602.02710"><cite>Maximum Likelihood Reinforcement Learning</cite></a> by Fahim Tajwar and others, February 2026. The results on math problems are the paper’s. The 16 answers to one problem are from the authors’ published training record.</p>
<p>The maze tests were run for this film with a language model of 3 million parameters. After 1,000 training steps it got 256 tries at each of 400 new mazes. The first maze was chosen because it is an extreme example. The mazes that run past stand for the thousands of mazes of the training, but they are from the test. The 256 small programs, the eight tries at a hard problem and the chances in the picture of all problems are made up.</p>`,
  },
  {
    id: "the-right-angle",
    title: "The Right Angle",
    voice: "clive",
    native: true,
    by: "the authors of the post",
    line: "AdamW’s step depends on the axes in which the weights are measured. So newer optimizers, such as SOAP, Muon and BATH, rotate the gradient, step, and rotate the step back. BATH looks for the rotation that makes one step lower the loss the most. The film works through the post’s two small examples in numbers, and then shows its runs with Llama models.",
    poster: 31.6,
    stills: { 1: 16.6, 2: 50.5, 3: 99.9, 4: 120.3, 5: 125.5, 6: 150, 7: 155.9, 8: 168, 9: 173, 10: 189.9, 11: 200, 12: 209, 13: 224.8, 14: 234.5, 15: 244, 16: 248, 17: 255, 18: 272.3, 19: 278.1, 20: 287, 21: 290.7 },
    sources: `<p>The film explains <a href="https://infinity-stars.github.io/blogs/BATH"><cite>BATH: A Better Basis for Descent</cite></a>, a blog post by Yuze Ge, Kang An, Yuxing Liu, Shiqian Ma, Tong Zhang and Jiaxiang Li, 2026. The final losses and the speedups are from its tables, and the loss curves and the learning-rate sweep are the data of its figures. The authors’ code is at <a href="https://github.com/ErstinAn/titanprecond">github.com/ErstinAn/titanprecond</a>. Shampoo is by Vineet Gupta, Tomer Koren and Yoram Singer, 2018, and SOAP is by Nikhil Vyas and others, 2024.</p>
<p>The loss with two weights is the example of the post’s second figure, and the one with three weights is its other example. The program computes every step, gain and cost in them from the post’s formulas, and it checks the results against the numbers that the post gives. In both examples, SOAP’s rotation is the exact set of directions of the curvature, which the real SOAP estimates while it trains. The real BATH doesn’t compute the cost exactly either. It uses an upper bound that is cheap to compute for matrices.</p>
<p>The formula for the weights W leaves out weight decay. In the authors’ runs, the momentum takes the place of the gradient when the rotations are updated.</p>
<p>The duck, the tiles and the drain are this film’s way of drawing the examples. The post has charts of its own.</p>`,
  },
  {
    id: "keep-it-up",
    title: "Keep It Up",
    voice: "clive",
    native: true,
    line: "An AI was trained in five steps, one skill at a time: chat, instructions, math, code and software repair. A network that learns something new tends to forget what it knew before, but this one kept almost everything, and it now solves more programming contest problems than the AI that taught it, which has more than 40 times as many parameters.",
    poster: 32.7,
    stills: { 1: 15.8, 2: 44.8, 3: 66.9, 6: 137.3, 10: 278, 11: 289 },
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2512.13607"><cite>Nemotron-Cascade: Scaling Cascaded Reinforcement Learning for General-Purpose Reasoning Models</cite></a> by Boxin Wang, Chankyu Lee, Nayeon Lee and others at NVIDIA, a paper of the conference NeurIPS 2026. The models and their training data are on <a href="https://huggingface.co/collections/nvidia/nemotron-cascade">Hugging Face</a>.</p>
<p>The paper has several models. The contest problems, the olympiad, the 2,232 rounds and the 225,280 math answers belong to the one with 14 billion parameters, and the falling and rising scores to the one with 8 billion. The two ways of training were compared with a model of 30 billion. Its score on each olympiad try is read from a figure. Each number comes from one training run. That the model keeps its old skills because it writes its own training data is the team’s explanation, and the paper doesn’t test it on its own.</p>
<p>The questions about five balls, an egg, the sea and a cup of tea are made up, and so are the answers and the two repairs. The chart with the sleeping judges has the order of the paper, in which math is checked fastest and software slowest, but the times in it are an illustration. So is the wall of right and wrong answers that gets lighter from round to round.</p>`,
  },
  {
    id: "a-table-is-a-carpet",
    title: "A Table Is a Carpet",
    voice: "clive",
    native: true,
    line: "Before a language model learns from a page, another model may have rewritten it. The film shows three kinds of rewritten page, and how many more questions the model answered right after reading each of them: the same facts with different wording, an extra line that states the obvious, and made-up names, like the ones that an old man gives his furniture in a Swiss story.",
    poster: 24.6,
    stills: { 1: 12.2, 2: 15.4, 3: 24.6, 4: 34.8, 5: 47, 6: 58.4, 7: 70.3, 8: 78.8, 9: 83, 10: 103.4, 11: 115, 12: 122.5, 13: 130.8, 14: 135.5, 15: 145.4, 16: 152, 17: 163.3, 18: 168.4, 19: 187.3, 20: 193.1, 21: 201.9, 22: 211.8, 23: 216.9, 24: 227.9, 25: 238.9, 26: 245.4, 27: 254.8, 28: 266, 29: 271, 30: 274.8, 31: 279.6, 32: 285.7, 33: 295.2, 34: 298.2 },
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.30115"><cite>Why Does Rewriting Pretraining Data Improve Generalization?</cite></a> by Jiyun Park, Jinwoo Kim, Kyungbin Min, Hoyeon Chang, Sohee Yang, Kyunghyun Cho and Seunghoon Hong, December 2026. The scores are from its tables 2, 3 and 5. They count exact answers and are averages of three runs. The story is <cite>A Table Is a Table</cite> by Peter Bichsel, from his book <cite>Kindergeschichten</cite> of 1969. How a model rewrote part of the training text of Kimi K2 is in section 2.2 of <a href="https://arxiv.org/abs/2507.20534">its report</a>. The study that found out why the order of the facts matters is <a href="https://arxiv.org/abs/2309.14316"><cite>Physics of Language Models: Part 3.1, Knowledge Storage and Extraction</cite></a> by Zeyuan Allen-Zhu and Yuanzhi Li, 2023. The extra line about Paul was first tried in <a href="https://arxiv.org/abs/2602.02470"><cite>Breaking the Reversal Curse in Autoregressive Language Models via Identity Bridge</cite></a> by Xutao Ma and others, 2026.</p>
<p>The page about Olivia and its rewrite are from the paper. The film shortens them and leaves out what the rewriter had made up, such as Olivia’s parents. The lines about Sinclair, Paul, Mereden, Anthony, Pemwick and Larkbury are the paper’s examples, too. The example with the ages of Alice, Tom and Martha was made for the film. In the paper’s own version the rule is a code that is hard to crack. The room, the old man and the llamas were drawn for the film.</p>`,
  },
  {
    id: "from-the-top",
    title: "From the Top",
    voice: "clive",
    native: true,
    line: "While the open model Qwen4 reads, ten of its layers store a key and a value for every token. LastKV keeps only the ones from a single layer and lets all the others read them. Then 32 coding agents fit on a GPU that had room for six, and the model loses a little quality.",
    poster: 31.8,
    stills: { 3: 51.9, 7: 135.6, 8: 160.9, 16: 238.5, 19: 282.5 },
    sources: `<p>The film explains <cite data-verbatim>Last Layer Key-Value Cache is All You Need</cite> by Zefan Cai, Sai Bi, Lin Zhang, Yicong Hong, Chongjian Ge, Xun Huang, Jiuxiang Gu, Junjie Hu and Hao Tan, December 2026. It is based on the authors’ <a href="https://zefancai.com/en/blog/lastkv/">article</a> and <a href="https://zefancai.com/research/lastkv/">project page</a>, on <a href="https://github.com/Zefan-Cai/LastKV">their code</a> and on the pages of <a href="https://huggingface.co/ZefanCai/LastKV-Qwen4-Preview">their models</a>, because the paper itself couldn’t be opened when the film was made. All scores, speeds and sizes are the authors’ own measurements. A gigabyte is 1,024 megabytes here.</p>
<p>The example with the river was computed for this film with Qwen4-35B-A3B. The 88 percent are from one of the 16 attention heads of layer 12, and the 39 percent are the average over all heads of layer 20. For the rank at a layer, the film takes the input of this layer, which its keys and values are made from, and sends it straight to the last step of the model, as if no other layers came in between. The run was repeated with 15 other landmarks. In 12 of the 16 texts, the right river was among the first five tokens at layer 36, counting every spelling of its name. In three of those 12, one of the lower layers had it there too.</p>
<p>In the picture of the whole cache, each dot is one number from this run. The stripes in the later scenes are the cache of 476 tokens of program code, and each of their pixels is the average of 32 numbers. The lines that the 32 agents write are made up.</p>`,
  },
  {
    id: "inside-voice",
    title: "Inside Voice",
    voice: "clive",
    native: true,
    line: "The input of a language model’s layers has far more energy in one direction than in the others, and the optimizer Muon makes its steps equally big in all of them. With 512 frogs, the film shows what goes wrong then, how Toner corrects it, and how many tokens that saves. It’s for viewers who know some machine learning, and it has no formulas.",
    poster: 25.3,
    stills: { 1: 12.5, 2: 36.6, 3: 57, 4: 64, 5: 89.9, 6: 99, 7: 111.3, 8: 124, 9: 130.5, 10: 164.9, 11: 174.5, 12: 182.5, 13: 202.9, 14: 220.3, 15: 244, 16: 256.5, 17: 266, 18: 273, 19: 281.5, 20: 285.4 },
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.47176"><cite>Toner: Improving Muon and AdamW with Input Geometry</cite></a> by Mohamad Amin Mohamadi, Kaiyue Wen, Tianhao Wang and Zhiyuan Li, December 2026. The energies, the tokens, the curvatures, the 267 runs, the losses, the savings and the costs are from the paper and from the data behind <a href="https://mohamad-amin.github.io/blog/toner/">the authors’ interactive post</a>. The savings are their estimates: they trained with Muon and with Toner on the same number of tokens, and read off fitted loss curves how many more tokens Muon would have needed.</p>
<p>A frog is an eigenvector of the second moment of a layer’s input, and its area is the eigenvalue. A full dose is the paper’s exponent of one half, and a quarter dose is one eighth. The two frogs that pull almost the same way are an example that was made for this film, and the program computes how far Muon turns their steps. The shares of 21% and 8% are computed from the measured energies for steps of equal length, which is what Muon makes them. The two valleys are drawn to the scale of the measured curvature, but nobody measured the loss along them. For AdamW, the authors use half a dose on both sides.</p>
<p>That <a href="https://arxiv.org/abs/2507.20534">Kimi K2</a> and <a href="https://arxiv.org/abs/2606.19348">DeepSeek-V4</a> were trained with versions of Muon is in the paper and in their own reports. The faces, the sounds of the frogs and the spa are made up.</p>`,
  },
  {
    id: "give-or-take",
    title: "Give or Take",
    voice: "clive",
    native: true,
    line: "A sheep knits a scarf, and the shortest description of its rows is the best guide to the next one. No computer can always find the shortest description. A paper from 2026 proves that you still learn the pattern if yours is a fixed number of bits longer, and that you may never learn it if yours is 1 percent longer.",
    poster: 69.5,
    stills: { 1: 4.7, 2: 26.4, 3: 31.6, 4: 34.9, 5: 40.9, 6: 57.1, 7: 63.8, 8: 69.5, 9: 97.1, 10: 111.1, 11: 119.5, 12: 132.5, 13: 138.5, 14: 143.5, 15: 151, 16: 163.5, 17: 170, 18: 178.5, 19: 186, 20: 194, 21: 204.5, 22: 215, 23: 229, 24: 241.6, 25: 247, 26: 257.2, 27: 264.2, 28: 271.3, 29: 277.2, 30: 282.2, 31: 288, 32: 294 },
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2606.04834"><cite>Prediction Under Imperfect Compression: A Theory of Approximate MDL</cite></a> by Qian Li, Xinyu Mao, Shang-Hua Teng and Guangxu Yang, one of four <a href="https://neurips.cc/virtual/2026/awards_detail">runners-up for the best paper</a> of the conference NeurIPS 2026. Its Theorem 3.1 is about a fixed number of bits and its Theorem 4.1 about a percentage. Theorems 3.2 and A.1 show why the length of the pattern has to count in full. The formula in small letters is from its abstract, where λ says how much that length counts. The limit for the shortest description is Corollary 14 of <a href="https://arxiv.org/abs/cs/0506022"><cite>Asymptotics of Discrete MDL for Online Prediction</cite></a> by Jan Poland and Marcus Hutter, 2005.</p>
<p>The proof that no computer can always find the shortest description builds on <a href="https://en.wikipedia.org/wiki/Berry_paradox">Berry’s paradox</a>. The film tells it in English words. The exact proof measures the length of computer programs.</p>
<p>The theorems of the two papers say what happens on average, and they need the true pattern to be one of the choices. With a percentage, the new paper proves that learning can fail, and not that it always does. What it means for a language model is the film’s own example.</p>
<p>The sheep, the scarves and the balls of yarn are the film’s own too. The lengths of the descriptions are exact in a small code that was made for it. The scarf with the coin flips is simulated, and the extra bits are averages. The odds that the language model gives to five words are made up.</p>`,
  },
  {
    id: "sea-level",
    title: "Sea Level",
    voice: "clive",
    native: true,
    line: "The sea around Indonesia usually stands half a meter higher than the sea off Ecuador, because the wind pushes the water there. In 2026, the wind let go. The film follows the warm water back across the Pacific, and shows how that turned into a super El Niño, what it does on both sides of the ocean, and how it should end.",
    poster: 258.6,
    stills: { 1: 51.4, 2: 110.4, 3: 127.2, 4: 166, 5: 179.2, 6: 183.6, 7: 195.6, 8: 203.2, 9: 216, 10: 221, 11: 231, 12: 258.6 },
    by: null,
    sources: `<p>The shapes are measured. How high the sea stands along the equator and how deep its warm layer reaches is from <a href="https://www.cpc.ncep.noaa.gov/products/GODAS/">GODAS</a>, and the rain is from CAMS_OPI, both by the American weather agency NOAA. Most of the big words are cut into the water, so a letter is as tall as the warm layer is deep at its place. The number 2027 is cut into the temperature of each year since 1850. The cloud is where it rained more than 6.5 millimeters a day, first in November 2025 and then in November 2026.</p>
<p>The film compares the sea between 150° and 170° east with the sea between 105° and 85° west. The warm layer ends where the water gets colder than 20 °C. What the film shows as usual is November 2025, when the slope was 62 centimeters. The average for November is 49. The slope is drawn about 8.5 million times steeper than it is, depths are drawn about 65,000 times too large, and the curves are smoothed a little.</p>
<p>How the wind and the water drive each other is explained by NOAA’s <a href="https://www.pmel.noaa.gov/elnino/what-is-el-nino">Pacific Marine Environmental Laboratory</a> and in <a href="https://www.climate.gov/news-features/blogs/enso/walker-circulation-ensos-atmospheric-buddy">its blog about El Niño</a>. The wave was seen by <a href="https://www.jpl.nasa.gov/news/nasa-european-sea-level-mission-homes-in-on-el-nino/">a satellite of NASA and its European partners</a>. The outlook for the summer is by NOAA’s <a href="https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/strengths/">Climate Prediction Center</a>, and the temperature of each year since 1850 and the forecast for 2027 are by <a href="https://www.metoffice.gov.uk/about-us/news-and-media/media-centre/weather-and-climate-news/2026/2027-heading-for-a-global-temperature-record">the Met Office</a>.</p>
<p>The news is from <a href="https://mag.hookandnet.com/2026/10/15/2026-10perueng/content.html">Hook and Net</a> for the fish off Peru, <a href="https://www.thestar.com.my/aseanplus/aseanplus-news/2026/12/27/indonesia-faces-risks-of-rising-food-prices-amid-looming-el-nino-threat">The Star</a> for the drought in Indonesia, <a href="https://tribune.net.ph/2026/12/10/wildfires-burned-over-35-m-hectares">AFP</a> for the fires, <a href="https://wmo.int/media/press-release/record-breaking-el-nino-set-continue-until-least-march-2027">the WMO</a> for the 49 million people, <a href="https://aljazeera.com/news/2026/11/28/el-nino-floods-hit-peru-and-ecuador-forcing-rescues-and-evacuations">Al Jazeera</a> for the floods, and <a href="https://science.nasa.gov/earth/earth-observatory/el-nino-rains-paint-the-atacama/">NASA</a> for the desert. All of it was checked on 1 January 2027, and some of it may have changed since. Researchers say that climate change, cleared forests and drained peat made the fires worse, too. The boats, the fish, the lines of the wind, the fire, the bowls, the town and the flowers are drawn freely, and so is everything after November 2026, because that is a forecast.</p>`,
  },
  {
    id: "late-bloomer",
    title: "Late Bloomer",
    voice: "clive",
    native: true,
    line: "For more than a week, a language model in training didn’t get any better. At least, that’s what its score said. Then the learning rate was turned down, and the score rose from 33 to 53. One person trained this model from scratch on a graphics card that was made for games.",
    poster: 286.7,
    stills: { 1: 13.4, 2: 32.3, 3: 68.4, 4: 83.4, 5: 90.2, 6: 146.5, 7: 169.9, 8: 209.9, 9: 226.9, 10: 259.6, 11: 278.3 },
    by: "the author of the paper",
    sources: `<p>The film explains <a href="https://arxiv.org/abs/2612.45579"><cite>Rootstock-1B: Training a 1B Language Model from Scratch on One Consumer GPU</cite></a> by Chad A. Capps, December 2026. The scores, the learning rate, the hours and the comparisons with other models are from this paper. Its author says that Claude helped with the code and the writing.</p>
<p>For the film, we ran the <a href="https://huggingface.co/ccapps42/Rootstock-1B">released model</a>, and it finished the sentence about the flowers with “down”. The numbers on the leaf are some of its weights. How they move in one step is drawn freely, and so are the valley and the way the first practice run falls apart. The question about the weather in Paris is our example for a fault that the paper describes: after one attempt at practicing, the model often said that something was missing in a question, although it was there.</p>
<p>Other models also got better when only their learning rate went down. That was measured by <a href="https://arxiv.org/abs/2405.18392">Hägele and others</a> and for <a href="https://arxiv.org/abs/2404.06395">MiniCPM</a>. The passage about Julia Butterfly Hill is from the reading test <a href="https://rajpurkar.github.io/SQuAD-explorer/">SQuAD v2</a>, and the texts of the four novels are from <a href="https://www.gutenberg.org/">Project Gutenberg</a>. The price of electricity is the average for homes in the United States in 2026, from the <a href="https://www.eia.gov/outlooks/steo/">Energy Information Administration</a>.</p>`,
  },
];
