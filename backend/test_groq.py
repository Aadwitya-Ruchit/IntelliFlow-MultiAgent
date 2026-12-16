from getpass import getpass
from groq import Groq

api_key = getpass("Enter your NEW Groq API key: ")

client = Groq(api_key=api_key)

response = client.chat.completions.create(
    model="openai/gpt-oss-120b",
    messages=[
        {
            "role": "user",
            "content": "Calculate the square root of 12345."
        }
    ]
)

print("\nGroq Response:")
print(response.choices[0].message.content)
