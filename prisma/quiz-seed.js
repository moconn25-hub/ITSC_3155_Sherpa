const questionBank = [
  {
    skill: "Python",
    questions: [
      {
        code: "python-list-index",
        prompt: "What is the index of the first item in a Python list?",
        explanation: "Python sequences use zero-based indexing.",
        options: [["0", true], ["1", false], ["-1", false], ["It depends on the list", false]]
      },
      {
        code: "python-dictionary-key",
        prompt: "Which expression retrieves the value stored under the key 'name'?",
        explanation: "Dictionary values are retrieved by indexing with their key.",
        options: [["record['name']", true], ["record.name()", false], ["record->name", false], ["get(record, name)", false]]
      }
    ]
  },
  {
    skill: "Algorithms",
    questions: [
      {
        code: "algorithm-binary-search",
        prompt: "What condition is required for binary search to work correctly?",
        explanation: "Binary search eliminates half the remaining search space based on order.",
        options: [["The input is sorted", true], ["The input has an even number of items", false], ["Every item is unique", false], ["The input is stored in a linked list", false]]
      },
      {
        code: "algorithm-linear-search",
        prompt: "In the worst case, how many items can a linear search inspect in a list of n items?",
        explanation: "A linear search may need to inspect every item.",
        options: [["n", true], ["log n", false], ["1", false], ["n squared", false]]
      }
    ]
  },
  {
    skill: "Data Structures",
    questions: [
      {
        code: "structures-stack-order",
        prompt: "Which access order does a stack use?",
        explanation: "A stack is last-in, first-out (LIFO).",
        options: [["Last in, first out", true], ["First in, first out", false], ["Smallest item first", false], ["Random order", false]]
      },
      {
        code: "structures-queue-order",
        prompt: "Which access order does a queue use?",
        explanation: "A queue is first-in, first-out (FIFO).",
        options: [["First in, first out", true], ["Last in, first out", false], ["Largest item first", false], ["Random order", false]]
      }
    ]
  },
  {
    skill: "Object-Oriented Programming",
    questions: [
      {
        code: "oop-class-instance",
        prompt: "In object-oriented programming, what is an object?",
        explanation: "An object is an instance created from a class.",
        options: [["An instance of a class", true], ["A database table", false], ["A function parameter", false], ["A compiler directive", false]]
      },
      {
        code: "oop-encapsulation",
        prompt: "What is a common purpose of encapsulation?",
        explanation: "Encapsulation groups state and behavior and controls access to internal details.",
        options: [["Hide internal state behind a public interface", true], ["Make every field globally accessible", false], ["Replace all methods with variables", false], ["Run a program in parallel", false]]
      }
    ]
  },
  {
    skill: "Computer Systems",
    questions: [
      {
        code: "systems-ram",
        prompt: "What is a typical role of RAM while a program is running?",
        explanation: "RAM provides fast, temporary storage for active data and instructions.",
        options: [["Hold active data and instructions temporarily", true], ["Permanently archive every file", false], ["Translate source code into machine code", false], ["Route network packets", false]]
      },
      {
        code: "systems-cpu",
        prompt: "Which component executes program instructions?",
        explanation: "The CPU fetches, decodes, and executes instructions.",
        options: [["CPU", true], ["Monitor", false], ["Keyboard", false], ["Power supply", false]]
      }
    ]
  },
  {
    skill: "Databases",
    questions: [
      {
        code: "database-primary-key",
        prompt: "What does a primary key identify in a relational table?",
        explanation: "A primary key uniquely identifies each row in its table.",
        options: [["A row uniquely", true], ["A database server", false], ["A sorted column only", false], ["A query result format", false]]
      },
      {
        code: "database-where-clause",
        prompt: "Which SQL clause filters rows based on a condition?",
        explanation: "WHERE restricts which rows a query returns.",
        options: [["WHERE", true], ["ORDER BY", false], ["GROUP BY", false], ["CREATE", false]]
      }
    ]
  },
  {
    skill: "Networking",
    questions: [
      {
        code: "network-ip-address",
        prompt: "What does an IP address identify for network communication?",
        explanation: "An IP address identifies a network interface or endpoint for routing.",
        options: [["A network endpoint", true], ["A web page heading", false], ["A file format", false], ["A CPU instruction", false]]
      },
      {
        code: "network-dns",
        prompt: "What is the main purpose of DNS?",
        explanation: "DNS resolves human-readable domain names to network records, commonly IP addresses.",
        options: [["Resolve domain names to network records", true], ["Encrypt every file on a computer", false], ["Schedule CPU tasks", false], ["Store relational tables", false]]
      }
    ]
  },
  {
    skill: "Web Development",
    questions: [
      {
        code: "web-html-role",
        prompt: "What is HTML primarily used to define?",
        explanation: "HTML structures the content of web documents.",
        options: [["Document structure and content", true], ["Database indexes", false], ["Network routing tables", false], ["Operating system processes", false]]
      },
      {
        code: "web-http-get",
        prompt: "What is the typical purpose of an HTTP GET request?",
        explanation: "GET requests retrieve a representation of a resource.",
        options: [["Retrieve a resource", true], ["Delete a database", false], ["Compile JavaScript", false], ["Change a DNS record", false]]
      }
    ]
  },
  {
    skill: "Security",
    questions: [
      {
        code: "security-password-hash",
        prompt: "Why should an application store password hashes instead of plaintext passwords?",
        explanation: "A suitable password hash reduces exposure if stored credentials are accessed.",
        options: [["To avoid storing recoverable passwords", true], ["To make passwords easier to email", false], ["To disable account verification", false], ["To guarantee every login is safe", false]]
      },
      {
        code: "security-least-privilege",
        prompt: "What does the principle of least privilege recommend?",
        explanation: "Each user or process should receive only the access needed for its task.",
        options: [["Grant only the access needed", true], ["Give every account administrator access", false], ["Reuse one password everywhere", false], ["Disable all audit logs", false]]
      }
    ]
  },
  {
    skill: "Statistics",
    questions: [
      {
        code: "statistics-median",
        prompt: "How is the median found in an ordered data set with an odd number of values?",
        explanation: "The median is the middle value after sorting.",
        options: [["Take the middle value", true], ["Take the largest value", false], ["Add all values without dividing", false], ["Take the most frequent value", false]]
      },
      {
        code: "statistics-mean",
        prompt: "How do you calculate the arithmetic mean?",
        explanation: "The arithmetic mean is the sum of values divided by their count.",
        options: [["Sum the values and divide by their count", true], ["Choose the middle value", false], ["Choose the most frequent value", false], ["Subtract the minimum from the maximum", false]]
      }
    ]
  },
  {
    skill: "Machine Learning",
    questions: [
      {
        code: "ml-training-data",
        prompt: "What is training data used for in supervised machine learning?",
        explanation: "Supervised learning uses examples with known targets to fit a model.",
        options: [["Fit model parameters using examples and targets", true], ["Measure network latency", false], ["Replace all evaluation", false], ["Guarantee zero prediction error", false]]
      },
      {
        code: "ml-overfitting",
        prompt: "What is a common sign of overfitting?",
        explanation: "An overfit model performs well on training data but generalizes poorly.",
        options: [["Strong training results but weak unseen-data results", true], ["Equal performance on all possible data", false], ["A model with no parameters", false], ["A dataset with no labels", false]]
      }
    ]
  },
  {
    skill: "Software Design",
    questions: [
      {
        code: "design-separation-concerns",
        prompt: "What is a benefit of separating concerns in software?",
        explanation: "Separating concerns keeps responsibilities distinct and makes change easier to manage.",
        options: [["Changes to one responsibility are less likely to affect unrelated parts", true], ["All code must live in one function", false], ["Tests become unnecessary", false], ["Every module must share mutable state", false]]
      },
      {
        code: "design-interface",
        prompt: "What should a well-defined module interface describe?",
        explanation: "An interface communicates how a module can be used without exposing its internals.",
        options: [["Its available operations and expected inputs/outputs", true], ["Every private implementation detail", false], ["The user's keyboard layout", false], ["The size of the source file", false]]
      }
    ]
  },
  {
    skill: "Software Testing",
    questions: [
      {
        code: "testing-unit",
        prompt: "What is the focus of a unit test?",
        explanation: "A unit test checks a small unit of behavior in isolation.",
        options: [["A small component or function", true], ["The entire production network", false], ["Only user documentation", false], ["The installation hardware", false]]
      },
      {
        code: "testing-regression",
        prompt: "Why run regression tests after a code change?",
        explanation: "Regression tests help detect whether existing behavior was broken.",
        options: [["To catch previously working behavior that has broken", true], ["To increase source-code size", false], ["To replace code review", false], ["To guarantee there are no defects", false]]
      }
    ]
  },
  {
    skill: "Mobile Development",
    questions: [
      {
        code: "mobile-responsive-layout",
        prompt: "What is a key goal of responsive mobile layouts?",
        explanation: "Responsive layouts adapt content to different viewport sizes and orientations.",
        options: [["Keep content usable across screen sizes", true], ["Force every screen to use a desktop width", false], ["Disable touch input", false], ["Remove all navigation", false]]
      },
      {
        code: "mobile-accessibility",
        prompt: "Which practice improves accessibility for mobile touch controls?",
        explanation: "Adequate target size and spacing make controls easier to activate.",
        options: [["Provide adequately sized, spaced touch targets", true], ["Use tiny unlabeled icons", false], ["Require color alone to convey meaning", false], ["Disable keyboard navigation", false]]
      }
    ]
  }
];

async function seedQuizQuestions(prisma) {
  for (const skillBank of questionBank) {
    const skill = await prisma.skill.findUnique({ where: { name: skillBank.skill } });
    if (!skill) {
      throw new Error(`Cannot seed quiz questions for missing skill: ${skillBank.skill}`);
    }

    for (const question of skillBank.questions) {
      const savedQuestion = await prisma.quizQuestion.upsert({
        where: { code: question.code },
        update: {
          skillId: skill.id,
          prompt: question.prompt,
          explanation: question.explanation
        },
        create: {
          code: question.code,
          skillId: skill.id,
          prompt: question.prompt,
          explanation: question.explanation
        }
      });
      for (const [index, [text, isCorrect]] of question.options.entries()) {
        await prisma.quizOption.upsert({
          where: { code: `${question.code}-${index + 1}` },
          update: { questionId: savedQuestion.id, text, isCorrect },
          create: {
            code: `${question.code}-${index + 1}`,
            questionId: savedQuestion.id,
            text,
            isCorrect
          }
        });
      }
    }
  }
}

module.exports = { seedQuizQuestions };
